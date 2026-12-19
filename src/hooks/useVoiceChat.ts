import { useCallback, useEffect, useRef, useState } from 'react';
import { BackgroundMode } from '@anuradev/capacitor-background-mode';
import { Capacitor } from '@capacitor/core';
import type Peer from 'peerjs';
import type { MediaConnection } from 'peerjs';
import type { PeerUser, ToastItem } from '../types/whiteboard';

export interface RemoteAudioStream {
  peerId: string;
  stream: MediaStream;
}

export interface ActiveSpeaker {
  userId: string;
  name: string;
  color: string;
  leaving: boolean;
}

interface AnalyserEntry {
  streamId: string;
  source: MediaStreamAudioSourceNode;
  analyser: AnalyserNode;
  data: Uint8Array<ArrayBuffer>;
}

interface UseVoiceChatOptions {
  inRoom: boolean;
  peer: Peer | null;
  myUserId: string;
  myName: string;
  users: PeerUser[];
  onSyncMicState: (isMuted: boolean) => void;
  onToast: (message: string, tone?: ToastItem['tone']) => void;
}

const SPEAK_RMS_THRESHOLD = 4.5;
const HOLD_SOLID_MS = 750;
const FADE_OUT_TOTAL_MS = 1050;

export function useVoiceChat({
  inRoom,
  peer,
  myUserId,
  myName,
  users,
  onSyncMicState,
  onToast,
}: UseVoiceChatOptions) {
  const [isMuted, setIsMuted] = useState(true);
  const [isRequestingMic, setIsRequestingMic] = useState(false);
  const [remoteStreams, setRemoteStreams] = useState<RemoteAudioStream[]>([]);
  const [activeSpeakers, setActiveSpeakers] = useState<ActiveSpeaker[]>([]);

  const inRoomRef = useRef(inRoom);
  const peerRef = useRef(peer);
  const myUserIdRef = useRef(myUserId);
  const myNameRef = useRef(myName);
  const usersRef = useRef(users);
  const isMutedRef = useRef(true);
  const onSyncMicStateRef = useRef(onSyncMicState);
  const onToastRef = useRef(onToast);

  inRoomRef.current = inRoom;
  peerRef.current = peer;
  myUserIdRef.current = myUserId;
  myNameRef.current = myName;
  usersRef.current = users;
  onSyncMicStateRef.current = onSyncMicState;
  onToastRef.current = onToast;

  const localStreamRef = useRef<MediaStream | null>(null);
  const outgoingCallsRef = useRef<Map<string, MediaConnection>>(new Map());
  const incomingCallsRef = useRef<Map<string, MediaConnection>>(new Map());
  const remoteStreamsMapRef = useRef<Map<string, MediaStream>>(new Map());

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analysersRef = useRef<Map<string, AnalyserEntry>>(new Map());
  const lastSpokeAtRef = useRef<Map<string, number>>(new Map());
  const lastSpeakersSigRef = useRef('');
  const bgModeEnabledRef = useRef(false);

  const enableBackgroundMic = useCallback(async () => {
    if (!Capacitor.isNativePlatform() || bgModeEnabledRef.current) return;
    try {
      await BackgroundMode.requestNotificationsPermission().catch(() => {});
      await BackgroundMode.requestMicrophonePermission();
      await BackgroundMode.enable({
        allowMicrophoneInBackground: true,
        title: 'StudyBoard Voice Active',
        text: 'Microphone is active for your study room',
        silent: false,
        resume: true,
      });
      bgModeEnabledRef.current = true;
    } catch {
      // Ignore if device denies foreground service or plugin unavailable
    }
  }, []);

  const disableBackgroundMic = useCallback(async () => {
    if (!Capacitor.isNativePlatform() || !bgModeEnabledRef.current) return;
    bgModeEnabledRef.current = false;
    try {
      await BackgroundMode.disable();
    } catch {
      // Ignore cleanup errors
    }
  }, []);

  const syncRemoteStreamsState = useCallback(() => {
    const list: RemoteAudioStream[] = [];
    remoteStreamsMapRef.current.forEach((stream, peerId) => {
      list.push({ peerId, stream });
    });
    setRemoteStreams(list);
  }, []);

  const ensureAudioContext = useCallback((): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    if (!audioCtxRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      audioCtxRef.current = new AudioCtx();
    }
    if (audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume().catch(() => {});
    }
    return audioCtxRef.current;
  }, []);

  const detachAnalyser = useCallback((peerId: string) => {
    const existing = analysersRef.current.get(peerId);
    if (existing) {
      try {
        existing.source.disconnect();
      } catch {
        // ignore
      }
      analysersRef.current.delete(peerId);
    }
    lastSpokeAtRef.current.delete(peerId);
  }, []);

  const attachAnalyser = useCallback(
    (peerId: string, stream: MediaStream) => {
      if (!peerId || stream.getAudioTracks().length === 0) return;
      const existing = analysersRef.current.get(peerId);
      if (existing && existing.streamId === stream.id) return;

      detachAnalyser(peerId);

      const ctx = ensureAudioContext();
      if (!ctx) return;

      try {
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.55;
        source.connect(analyser);
        const buffer = new ArrayBuffer(analyser.frequencyBinCount);
        const data = new Uint8Array(buffer);
        analysersRef.current.set(peerId, {
          streamId: stream.id,
          source,
          analyser,
          data,
        });
      } catch {
        // Ignore streams that cannot attach to Web Audio in constrained WebViews
      }
    },
    [detachAnalyser, ensureAudioContext]
  );

  const callPeerWithVoice = useCallback(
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
            type: 'voice-chat',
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
        // Peer might be disconnecting; next sync will retry if still present
      }
    },
    []
  );

  const handleIncomingCall = useCallback(
    (call: MediaConnection) => {
      const meta = call.metadata as { type?: string } | undefined;
      if (meta?.type && meta.type !== 'voice-chat') {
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
        // Answer receive-only; outbound audio is sent cleanly via outgoing peer.call
        call.answer();
      } catch {
        incomingCallsRef.current.delete(call.peer);
        return;
      }

      call.on('stream', (remoteStream) => {
        if (!inRoomRef.current) return;
        remoteStreamsMapRef.current.set(call.peer, remoteStream);
        syncRemoteStreamsState();
        attachAnalyser(call.peer, remoteStream);
      });

      const cleanupIncoming = () => {
        if (incomingCallsRef.current.get(call.peer) === call) {
          incomingCallsRef.current.delete(call.peer);
          remoteStreamsMapRef.current.delete(call.peer);
          detachAnalyser(call.peer);
          syncRemoteStreamsState();
        }
      };

      call.on('close', cleanupIncoming);
      call.on('error', cleanupIncoming);
    },
    [attachAnalyser, detachAnalyser, syncRemoteStreamsState]
  );

  const cleanupAllVoice = useCallback(() => {
    outgoingCallsRef.current.forEach((call) => {
      try {
        call.close();
      } catch {
        // ignore
      }
    });
    outgoingCallsRef.current.clear();

    incomingCallsRef.current.forEach((call) => {
      try {
        call.close();
      } catch {
        // ignore
      }
    });
    incomingCallsRef.current.clear();

    remoteStreamsMapRef.current.clear();
    setRemoteStreams([]);

    analysersRef.current.forEach((entry) => {
      try {
        entry.source.disconnect();
      } catch {
        // ignore
      }
    });
    analysersRef.current.clear();
    lastSpokeAtRef.current.clear();
    lastSpeakersSigRef.current = '';
    setActiveSpeakers([]);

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

    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }

    isMutedRef.current = true;
    setIsMuted(true);
    setIsRequestingMic(false);
    void disableBackgroundMic();
  }, [disableBackgroundMic]);

  // Cleanup when leaving room or unmounting
  useEffect(() => {
    if (!inRoom) {
      cleanupAllVoice();
    }
  }, [cleanupAllVoice, inRoom]);

  useEffect(() => {
    return () => {
      cleanupAllVoice();
    };
  }, [cleanupAllVoice]);

  // Keep voice mesh synchronized when peers join or leave
  useEffect(() => {
    if (!inRoom) return;

    const activeUserIds = new Set(users.map((u) => u.id));

    outgoingCallsRef.current.forEach((call, peerId) => {
      if (!activeUserIds.has(peerId)) {
        try {
          call.close();
        } catch {
          // ignore
        }
        outgoingCallsRef.current.delete(peerId);
      }
    });

    incomingCallsRef.current.forEach((call, peerId) => {
      if (!activeUserIds.has(peerId)) {
        try {
          call.close();
        } catch {
          // ignore
        }
        incomingCallsRef.current.delete(peerId);
        remoteStreamsMapRef.current.delete(peerId);
        detachAnalyser(peerId);
        syncRemoteStreamsState();
      }
    });

    const stream = localStreamRef.current;
    if (stream && peer && !peer.destroyed) {
      for (const user of users) {
        if (user.id !== myUserId) {
          callPeerWithVoice(user.id, stream);
        }
      }
    }
  }, [
    callPeerWithVoice,
    detachAnalyser,
    inRoom,
    myUserId,
    peer,
    syncRemoteStreamsState,
    users,
  ]);

  // Poll AnalyserNode volumes to drive smooth Active Speaker pills
  useEffect(() => {
    if (!inRoom) return;

    const timer = window.setInterval(() => {
      const now = Date.now();

      analysersRef.current.forEach((entry, peerId) => {
        if (peerId === myUserIdRef.current) {
          if (isMutedRef.current) return;
        } else {
          const remoteUser = usersRef.current.find((u) => u.id === peerId);
          if (!remoteUser || remoteUser.isMicMuted) return;
        }

        entry.analyser.getByteTimeDomainData(entry.data);
        let sumSq = 0;
        for (let i = 0; i < entry.data.length; i++) {
          const centered = entry.data[i] - 128;
          sumSq += centered * centered;
        }
        const rms = Math.sqrt(sumSq / entry.data.length);
        if (rms >= SPEAK_RMS_THRESHOLD) {
          lastSpokeAtRef.current.set(peerId, now);
        }
      });

      const candidates: Array<ActiveSpeaker & { lastSpokeAt: number }> = [];

      lastSpokeAtRef.current.forEach((ts, peerId) => {
        const elapsed = now - ts;
        if (elapsed >= FADE_OUT_TOTAL_MS) {
          lastSpokeAtRef.current.delete(peerId);
          return;
        }

        if (peerId === myUserIdRef.current && isMutedRef.current) {
          lastSpokeAtRef.current.delete(peerId);
          return;
        }

        const user = usersRef.current.find((u) => u.id === peerId);
        if (!user) {
          lastSpokeAtRef.current.delete(peerId);
          return;
        }

        candidates.push({
          userId: user.id,
          name: user.id === myUserIdRef.current ? `${user.name} (You)` : user.name,
          color: user.color,
          leaving: elapsed >= HOLD_SOLID_MS,
          lastSpokeAt: ts,
        });
      });

      candidates.sort((a, b) => b.lastSpokeAt - a.lastSpokeAt);
      const topTwo: ActiveSpeaker[] = candidates
        .slice(0, 2)
        .map(({ userId, name, color, leaving }) => ({
          userId,
          name,
          color,
          leaving,
        }));

      const nextSig = topTwo
        .map((s) => `${s.userId}:${s.name}:${s.color}:${s.leaving ? 1 : 0}`)
        .join('|');

      if (nextSig !== lastSpeakersSigRef.current) {
        lastSpeakersSigRef.current = nextSig;
        setActiveSpeakers(topTwo);
      }
    }, 100);

    return () => window.clearInterval(timer);
  }, [inRoom]);

  const toggleMic = useCallback(async () => {
    if (!inRoomRef.current || isRequestingMic) return;

    // Currently muted -> unmute
    if (isMutedRef.current) {
      ensureAudioContext();

      if (!localStreamRef.current) {
        if (
          typeof navigator === 'undefined' ||
          !navigator.mediaDevices ||
          typeof navigator.mediaDevices.getUserMedia !== 'function'
        ) {
          onToastRef.current(
            'Voice chat microphone is not supported in this browser.',
            'error'
          );
          return;
        }

        try {
          setIsRequestingMic(true);
          const stream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });

          if (!inRoomRef.current) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }

          stream.getAudioTracks().forEach((track) => {
            track.enabled = true;
          });
          localStreamRef.current = stream;

          if (myUserIdRef.current) {
            attachAnalyser(myUserIdRef.current, stream);
          }

          for (const user of usersRef.current) {
            if (user.id !== myUserIdRef.current) {
              callPeerWithVoice(user.id, stream);
            }
          }

          isMutedRef.current = false;
          setIsMuted(false);
          onSyncMicStateRef.current(false);
          void enableBackgroundMic();
          onToastRef.current('Microphone is live', 'success');
        } catch (err) {
          const domErr = err as { name?: string };
          if (
            domErr?.name === 'NotAllowedError' ||
            domErr?.name === 'PermissionDeniedError'
          ) {
            onToastRef.current(
              'Microphone permission denied. Allow mic access to talk.',
              'warning'
            );
          } else if (domErr?.name === 'NotFoundError') {
            onToastRef.current(
              'No microphone detected on this device.',
              'error'
            );
          } else {
            onToastRef.current(
              'Could not start voice chat microphone.',
              'error'
            );
          }
        } finally {
          setIsRequestingMic(false);
        }
        return;
      }

      // Already have stream -> unmute track immediately
      localStreamRef.current.getAudioTracks().forEach((track) => {
        track.enabled = true;
      });
      if (myUserIdRef.current) {
        attachAnalyser(myUserIdRef.current, localStreamRef.current);
      }
      for (const user of usersRef.current) {
        if (user.id !== myUserIdRef.current) {
          callPeerWithVoice(user.id, localStreamRef.current);
        }
      }
      isMutedRef.current = false;
      setIsMuted(false);
      onSyncMicStateRef.current(false);
      void enableBackgroundMic();
      return;
    }

    // Currently live -> mute instantly
    localStreamRef.current?.getAudioTracks().forEach((track) => {
      track.enabled = false;
    });
    if (myUserIdRef.current) {
      lastSpokeAtRef.current.delete(myUserIdRef.current);
    }
    isMutedRef.current = true;
    setIsMuted(true);
    onSyncMicStateRef.current(true);
    void disableBackgroundMic();
  }, [
    attachAnalyser,
    callPeerWithVoice,
    disableBackgroundMic,
    enableBackgroundMic,
    ensureAudioContext,
    isRequestingMic,
  ]);

  return {
    isMuted,
    isRequestingMic,
    remoteStreams,
    activeSpeakers,
    toggleMic,
    handleIncomingCall,
  };
}
