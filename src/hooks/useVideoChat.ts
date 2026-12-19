import { useCallback, useEffect, useRef, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import type Peer from 'peerjs';
import type { MediaConnection } from 'peerjs';
import type { PeerUser, ToastItem } from '../types/whiteboard';

export type CameraFacingMode = 'user' | 'environment';

export interface RemoteVideoStream {
  peerId: string;
  name: string;
  color: string;
  stream: MediaStream;
}

interface UseVideoChatOptions {
  inRoom: boolean;
  peer: Peer | null;
  myUserId: string;
  myName: string;
  users: PeerUser[];
  onSyncCamState: (isCamOn: boolean) => void;
  onToast: (message: string, tone?: ToastItem['tone']) => void;
}

function buildVideoConstraints(facingMode: CameraFacingMode): MediaTrackConstraints {
  return {
    facingMode,
    width: { ideal: 480 },
    height: { ideal: 360 },
    frameRate: { ideal: 15, max: 20 },
  };
}

export function useVideoChat({
  inRoom,
  peer,
  myUserId,
  myName,
  users,
  onSyncCamState,
  onToast,
}: UseVideoChatOptions) {
  const [isCamOn, setIsCamOn] = useState(false);
  const [isRequestingCam, setIsRequestingCam] = useState(false);
  const [facingMode, setFacingMode] = useState<CameraFacingMode>('user');
  const [localVideoStream, setLocalVideoStream] = useState<MediaStream | null>(
    null
  );
  const [remoteVideoStreams, setRemoteVideoStreams] = useState<
    RemoteVideoStream[]
  >([]);

  const inRoomRef = useRef(inRoom);
  const peerRef = useRef(peer);
  const myUserIdRef = useRef(myUserId);
  const myNameRef = useRef(myName);
  const usersRef = useRef(users);
  const isCamOnRef = useRef(false);
  const facingModeRef = useRef<CameraFacingMode>('user');
  const onSyncCamStateRef = useRef(onSyncCamState);
  const onToastRef = useRef(onToast);

  inRoomRef.current = inRoom;
  peerRef.current = peer;
  myUserIdRef.current = myUserId;
  myNameRef.current = myName;
  usersRef.current = users;
  onSyncCamStateRef.current = onSyncCamState;
  onToastRef.current = onToast;

  const localStreamRef = useRef<MediaStream | null>(null);
  const outgoingCallsRef = useRef<Map<string, MediaConnection>>(new Map());
  const incomingCallsRef = useRef<Map<string, MediaConnection>>(new Map());
  const remoteStreamsMapRef = useRef<Map<string, MediaStream>>(new Map());
  const wasCamOnBeforePauseRef = useRef(false);
  const isPausedByLifecycleRef = useRef(false);
  const isResumingCamRef = useRef(false);

  const syncRemoteStreamsState = useCallback(() => {
    const list: RemoteVideoStream[] = [];
    remoteStreamsMapRef.current.forEach((stream, peerId) => {
      const user = usersRef.current.find((u) => u.id === peerId);
      if (user && user.isCamOn === false) {
        return;
      }
      list.push({
        peerId,
        name: user?.name || 'Participant',
        color: user?.color || '#2563EB',
        stream,
      });
    });
    setRemoteVideoStreams(list);
  }, []);

  const callPeerWithVideo = useCallback(
    (targetPeerId: string, stream: MediaStream) => {
      const currentPeer = peerRef.current;
      if (
        !currentPeer ||
        currentPeer.destroyed ||
        !targetPeerId ||
        targetPeerId === myUserIdRef.current
      ) {
        return;
      }

      if (outgoingCallsRef.current.has(targetPeerId)) {
        return;
      }

      try {
        const call = currentPeer.call(targetPeerId, stream, {
          metadata: {
            type: 'video-cam',
            name: myNameRef.current || 'Student',
          },
        });
        outgoingCallsRef.current.set(targetPeerId, call);

        const cleanupOutgoing = () => {
          if (outgoingCallsRef.current.get(targetPeerId) === call) {
            outgoingCallsRef.current.delete(targetPeerId);
          }
        };

        call.on('close', cleanupOutgoing);
        call.on('error', cleanupOutgoing);
      } catch {
        // Ignore transient signaling errors
      }
    },
    []
  );

  const handleIncomingVideoCall = useCallback(
    (call: MediaConnection) => {
      const meta = call.metadata as { type?: string } | undefined;
      if (meta?.type !== 'video-cam') {
        return;
      }

      const prevCall = incomingCallsRef.current.get(call.peer);
      if (prevCall && prevCall !== call) {
        try {
          prevCall.close();
        } catch {
          // ignore
        }
      }
      incomingCallsRef.current.set(call.peer, call);

      try {
        // Receive-only answer; outbound camera uses separate outgoing peer.call
        call.answer();
      } catch {
        incomingCallsRef.current.delete(call.peer);
        return;
      }

      call.on('stream', (remoteStream) => {
        if (!inRoomRef.current) return;
        remoteStreamsMapRef.current.set(call.peer, remoteStream);
        syncRemoteStreamsState();
      });

      const cleanupIncoming = () => {
        if (incomingCallsRef.current.get(call.peer) === call) {
          incomingCallsRef.current.delete(call.peer);
          remoteStreamsMapRef.current.delete(call.peer);
          syncRemoteStreamsState();
        }
      };

      call.on('close', cleanupIncoming);
      call.on('error', cleanupIncoming);
    },
    [syncRemoteStreamsState]
  );

  const stopLocalCamera = useCallback((syncState = true) => {
    outgoingCallsRef.current.forEach((call) => {
      try {
        call.close();
      } catch {
        // ignore
      }
    });
    outgoingCallsRef.current.clear();

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      localStreamRef.current = null;
    }

    isCamOnRef.current = false;
    wasCamOnBeforePauseRef.current = false;
    isPausedByLifecycleRef.current = false;
    setIsCamOn(false);
    setLocalVideoStream(null);
    if (syncState) {
      onSyncCamStateRef.current(false);
    }
  }, []);

  const replaceOrRecallVideoTrack = useCallback(
    (stream: MediaStream) => {
      const newVideoTrack = stream.getVideoTracks()[0];
      if (!newVideoTrack) return;

      const peersToRecall: string[] = [];
      outgoingCallsRef.current.forEach((call, targetPeerId) => {
        const sender = call.peerConnection
          ?.getSenders()
          .find((s) => s.track?.kind === 'video');
        if (sender && typeof sender.replaceTrack === 'function') {
          sender.replaceTrack(newVideoTrack).catch(() => {
            peersToRecall.push(targetPeerId);
          });
        } else {
          peersToRecall.push(targetPeerId);
        }
      });

      for (const user of usersRef.current) {
        if (
          user.id !== myUserIdRef.current &&
          !outgoingCallsRef.current.has(user.id) &&
          !peersToRecall.includes(user.id)
        ) {
          peersToRecall.push(user.id);
        }
      }

      for (const targetPeerId of peersToRecall) {
        const oldCall = outgoingCallsRef.current.get(targetPeerId);
        if (oldCall) {
          try {
            oldCall.close();
          } catch {
            // ignore
          }
          outgoingCallsRef.current.delete(targetPeerId);
        }
        callPeerWithVideo(targetPeerId, stream);
      }
    },
    [callPeerWithVideo]
  );

  const cleanupAllVideo = useCallback(() => {
    stopLocalCamera(false);

    incomingCallsRef.current.forEach((call) => {
      try {
        call.close();
      } catch {
        // ignore
      }
    });
    incomingCallsRef.current.clear();
    remoteStreamsMapRef.current.clear();
    setRemoteVideoStreams([]);
    facingModeRef.current = 'user';
    setFacingMode('user');
    setIsRequestingCam(false);
  }, [stopLocalCamera]);

  useEffect(() => {
    if (!inRoom) {
      cleanupAllVideo();
    }
  }, [cleanupAllVideo, inRoom]);

  useEffect(() => {
    return () => {
      cleanupAllVideo();
    };
  }, [cleanupAllVideo]);

  // Auto-pause camera when app loses focus / opens file picker, and resume on return
  useEffect(() => {
    if (!inRoom) return;

    const pauseCameraForBackground = () => {
      if (!isCamOnRef.current || isPausedByLifecycleRef.current) return;
      wasCamOnBeforePauseRef.current = true;
      isPausedByLifecycleRef.current = true;
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          try {
            track.stop();
          } catch {
            // ignore
          }
        });
        localStreamRef.current = null;
      }
      setLocalVideoStream(null);
    };

    const resumeCameraFromBackground = async () => {
      if (!isPausedByLifecycleRef.current) return;
      isPausedByLifecycleRef.current = false;

      if (
        !inRoomRef.current ||
        !wasCamOnBeforePauseRef.current ||
        !isCamOnRef.current ||
        isResumingCamRef.current
      ) {
        wasCamOnBeforePauseRef.current = false;
        return;
      }

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        wasCamOnBeforePauseRef.current = false;
        return;
      }

      wasCamOnBeforePauseRef.current = false;
      isResumingCamRef.current = true;

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: buildVideoConstraints(facingModeRef.current),
          audio: false,
        });

        if (!inRoomRef.current || !isCamOnRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        localStreamRef.current = stream;
        setLocalVideoStream(stream);
        replaceOrRecallVideoTrack(stream);
      } catch {
        onToastRef.current(
          'Could not resume camera automatically.',
          'warning'
        );
        stopLocalCamera(true);
      } finally {
        isResumingCamRef.current = false;
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        pauseCameraForBackground();
      } else {
        void resumeCameraFromBackground();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    let appStateHandle: PluginListenerHandle | null = null;
    if (Capacitor.isNativePlatform()) {
      CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (isActive) {
          void resumeCameraFromBackground();
        } else {
          pauseCameraForBackground();
        }
      })
        .then((handle) => {
          appStateHandle = handle;
        })
        .catch(() => {});
    }

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (appStateHandle) {
        void appStateHandle.remove();
      }
    };
  }, [inRoom, replaceOrRecallVideoTrack, stopLocalCamera]);

  // Keep camera connections synced with room participants and late joiners
  useEffect(() => {
    if (!inRoom) return;

    const userMap = new Map(users.map((u) => [u.id, u]));

    outgoingCallsRef.current.forEach((call, peerId) => {
      if (!userMap.has(peerId)) {
        try {
          call.close();
        } catch {
          // ignore
        }
        outgoingCallsRef.current.delete(peerId);
      }
    });

    incomingCallsRef.current.forEach((call, peerId) => {
      const user = userMap.get(peerId);
      if (!user || user.isCamOn === false) {
        try {
          call.close();
        } catch {
          // ignore
        }
        incomingCallsRef.current.delete(peerId);
        remoteStreamsMapRef.current.delete(peerId);
      }
    });

    syncRemoteStreamsState();

    const stream = localStreamRef.current;
    if (isCamOnRef.current && stream && peer && !peer.destroyed) {
      for (const user of users) {
        if (user.id !== myUserId) {
          callPeerWithVideo(user.id, stream);
        }
      }
    }
  }, [
    callPeerWithVideo,
    inRoom,
    isCamOn,
    myUserId,
    peer,
    syncRemoteStreamsState,
    users,
  ]);

  const toggleCamera = useCallback(async () => {
    if (!inRoomRef.current || isRequestingCam) return;

    if (isCamOnRef.current) {
      stopLocalCamera(true);
      return;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      onToastRef.current(
        'Camera is not supported in this browser.',
        'error'
      );
      return;
    }

    try {
      setIsRequestingCam(true);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: buildVideoConstraints(facingModeRef.current),
        audio: false,
      });

      if (!inRoomRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      localStreamRef.current = stream;
      isCamOnRef.current = true;
      setIsCamOn(true);
      setLocalVideoStream(stream);
      onSyncCamStateRef.current(true);

      for (const user of usersRef.current) {
        if (user.id !== myUserIdRef.current) {
          callPeerWithVideo(user.id, stream);
        }
      }
    } catch (err) {
      const domErr = err as { name?: string };
      if (
        domErr?.name === 'NotAllowedError' ||
        domErr?.name === 'PermissionDeniedError'
      ) {
        onToastRef.current(
          'Camera permission denied. Allow camera access to share video.',
          'warning'
        );
      } else if (domErr?.name === 'NotFoundError') {
        onToastRef.current('No camera detected on this device.', 'error');
      } else {
        onToastRef.current('Could not start camera video.', 'error');
      }
    } finally {
      setIsRequestingCam(false);
    }
  }, [callPeerWithVideo, isRequestingCam, stopLocalCamera]);

  const flipCamera = useCallback(async () => {
    if (!inRoomRef.current || !isCamOnRef.current || isRequestingCam) return;
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      return;
    }

    const prevFacing = facingModeRef.current;
    const nextFacing: CameraFacingMode =
      prevFacing === 'user' ? 'environment' : 'user';

    try {
      setIsRequestingCam(true);

      // Stop active tracks first so mobile Android WebView can release hardware camera
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((t) => {
          try {
            t.stop();
          } catch {
            // ignore
          }
        });
      }

      let newStream: MediaStream;
      let appliedFacing: CameraFacingMode = nextFacing;

      try {
        newStream = await navigator.mediaDevices.getUserMedia({
          video: buildVideoConstraints(nextFacing),
          audio: false,
        });
      } catch {
        appliedFacing = prevFacing;
        newStream = await navigator.mediaDevices.getUserMedia({
          video: buildVideoConstraints(prevFacing),
          audio: false,
        });
        onToastRef.current(
          'Secondary camera unavailable on this device.',
          'warning'
        );
      }

      if (!inRoomRef.current) {
        newStream.getTracks().forEach((t) => t.stop());
        return;
      }

      localStreamRef.current = newStream;
      facingModeRef.current = appliedFacing;
      setFacingMode(appliedFacing);
      setLocalVideoStream(newStream);

      replaceOrRecallVideoTrack(newStream);
    } catch {
      onToastRef.current('Could not switch camera.', 'error');
      stopLocalCamera(true);
    } finally {
      setIsRequestingCam(false);
    }
  }, [isRequestingCam, replaceOrRecallVideoTrack, stopLocalCamera]);

  return {
    isCamOn,
    isRequestingCam,
    facingMode,
    localVideoStream,
    remoteVideoStreams,
    toggleCamera,
    flipCamera,
    handleIncomingVideoCall,
  };
}
