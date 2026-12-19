import { useCallback, useEffect, useRef, useState } from 'react';
import Peer, { type DataConnection, type MediaConnection } from 'peerjs';
import {
  type BackgroundStyle,
  type BoardPage,
  type BoardState,
  type ChatMessage,
  type ConnectionStatus,
  type LaserPointPacket,
  type MediaObject,
  type PeerUser,
  type ShapeObject,
  type SideNoteData,
  type StickyNoteObject,
  type StrokeObject,
  type SyncMessage,
  type TextObject,
  type ToastItem,
  USER_BADGE_COLORS,
} from '../types/whiteboard';
import { uid } from '../utils/mediaProcessor';
import type { SavedRoomRecord } from '../utils/savedRoomsDb';

const PEER_PREFIX = 'sb26-room-';
const ROOM_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun3.l.google.com:19302' },
  { urls: 'stun:stun4.l.google.com:19302' },
  { urls: 'stun:global.stun.twilio.com:3478' },
];

export function createBoardPage(
  id: string,
  name: string,
  backgroundStyle: BackgroundStyle = 'blank'
): BoardPage {
  return {
    id,
    name,
    starred: false,
    strokes: [],
    shapes: [],
    textItems: [],
    stickyNotes: [],
    sideNote: { content: '', updatedAt: 0 },
    mediaItems: [],
    backgroundStyle,
  };
}

function normalizeBoardState(state: BoardState): BoardState {
  return {
    ...state,
    boards: state.boards.map((p) => ({
      ...p,
      starred: Boolean(p.starred),
      strokes: Array.isArray(p.strokes) ? p.strokes : [],
      shapes: Array.isArray(p.shapes) ? p.shapes : [],
      textItems: Array.isArray(p.textItems) ? p.textItems : [],
      stickyNotes: Array.isArray(p.stickyNotes) ? p.stickyNotes : [],
      sideNote:
        p.sideNote && typeof p.sideNote.content === 'string'
          ? p.sideNote
          : { content: '', updatedAt: 0 },
      mediaItems: Array.isArray(p.mediaItems) ? p.mediaItems : [],
    })),
  };
}

function createInitialBoardState(): BoardState {
  const firstPage = createBoardPage('page-1', 'Page 1', 'blank');
  return {
    boards: [firstPage],
    activeBoardId: firstPage.id,
  };
}

export function generateRoomCode(): string {
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)];
  }
  return `STUDY-${suffix}`;
}

export function normalizeRoomCode(input: string): string {
  const cleaned = input.trim().toUpperCase().replace(/[^A-Z0-9-]/g, '');
  if (!cleaned) return '';
  if (cleaned.startsWith('STUDY-')) {
    return cleaned;
  }
  if (cleaned.startsWith('STUDY') && cleaned.length > 5) {
    return `STUDY-${cleaned.slice(5)}`;
  }
  return `STUDY-${cleaned}`;
}

function roomCodeToPeerId(roomCode: string): string {
  const suffix = roomCode.replace(/^STUDY-/, '').replace(/[^A-Z0-9]/g, '');
  return `${PEER_PREFIX}${suffix}`;
}

function upsertById<T extends { id: string }>(list: T[], item: T): T[] {
  const idx = list.findIndex((x) => x.id === item.id);
  if (idx === -1) return [...list, item];
  const next = list.slice();
  next[idx] = item;
  return next;
}

function updateBoardById(
  state: BoardState,
  boardId: string,
  updater: (page: BoardPage) => BoardPage
): BoardState {
  let changed = false;
  const boards = state.boards.map((page) => {
    if (page.id !== boardId) return page;
    changed = true;
    return updater(page);
  });
  return changed ? { ...state, boards } : state;
}

type UndoEntry =
  | {
      action: 'remove';
      kind: 'stroke' | 'shape' | 'text' | 'sticky';
      id: string;
    }
  | { action: 'restore'; kind: 'shape'; item: ShapeObject }
  | { action: 'restore'; kind: 'sticky'; item: StickyNoteObject };

interface UsePeerRoomOptions {
  onPdfPageRequested?: (
    boardId: string,
    mediaId: string,
    targetPage: number,
    clearAnnotations: boolean
  ) => void;
  onRemoteLaserPoint?: (packet: LaserPointPacket) => void;
  onRemoteChatMessage?: (message: ChatMessage) => void;
  onIncomingCall?: (call: MediaConnection) => void;
}

export function usePeerRoom(options: UsePeerRoomOptions = {}) {
  const [inRoom, setInRoom] = useState(false);
  const [isHost, setIsHost] = useState(false);
  const [roomCode, setRoomCode] = useState('');
  const [myUserId, setMyUserId] = useState('');
  const [peerInstance, setPeerInstance] = useState<Peer | null>(null);
  const [users, setUsers] = useState<PeerUser[]>([]);
  const [boardState, setBoardState] = useState<BoardState>(() =>
    createInitialBoardState()
  );
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [status, setStatus] = useState<ConnectionStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Per-page undo history stacks for objects created locally
  const undoStacksRef = useRef<Map<string, UndoEntry[]>>(new Map());

  const peerRef = useRef<Peer | null>(null);
  const hostConnRef = useRef<DataConnection | null>(null);
  const guestConnsRef = useRef<Map<string, DataConnection>>(new Map());
  const usersRef = useRef<PeerUser[]>([]);
  const boardRef = useRef<BoardState>(boardState);
  const chatRef = useRef<ChatMessage[]>([]);
  const isHostRef = useRef(false);
  const roomCodeRef = useRef('');
  const myNameRef = useRef('');
  const myUserIdRef = useRef('');
  const intentionallyLeavingRef = useRef(false);
  const reconnectTimerRef = useRef<number | null>(null);

  const pdfPageCallbackRef = useRef(options.onPdfPageRequested);
  const laserCallbackRef = useRef(options.onRemoteLaserPoint);
  const chatCallbackRef = useRef(options.onRemoteChatMessage);
  const incomingCallCallbackRef = useRef(options.onIncomingCall);

  useEffect(() => {
    pdfPageCallbackRef.current = options.onPdfPageRequested;
  }, [options.onPdfPageRequested]);

  useEffect(() => {
    laserCallbackRef.current = options.onRemoteLaserPoint;
  }, [options.onRemoteLaserPoint]);

  useEffect(() => {
    chatCallbackRef.current = options.onRemoteChatMessage;
  }, [options.onRemoteChatMessage]);

  useEffect(() => {
    incomingCallCallbackRef.current = options.onIncomingCall;
  }, [options.onIncomingCall]);

  const pushToast = useCallback(
    (message: string, tone: ToastItem['tone'] = 'neutral') => {
      const id = uid('toast');
      setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 3200);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const syncBoardState = useCallback(
    (updater: (prev: BoardState) => BoardState) => {
      setBoardState((prev) => {
        const next = updater(prev);
        boardRef.current = next;
        return next;
      });
    },
    []
  );

  const syncUsers = useCallback((nextUsers: PeerUser[]) => {
    usersRef.current = nextUsers;
    setUsers(nextUsers);
  }, []);

  const syncChatMessages = useCallback(
    (updater: (prev: ChatMessage[]) => ChatMessage[]) => {
      setChatMessages((prev) => {
        const next = updater(prev).slice(-200);
        chatRef.current = next;
        return next;
      });
    },
    []
  );

  const broadcastFromHost = useCallback(
    (msg: SyncMessage, excludePeerId?: string) => {
      guestConnsRef.current.forEach((conn, peerId) => {
        if (peerId !== excludePeerId && conn.open) {
          try {
            conn.send(msg);
          } catch {
            // Connection might be closing; close handler will clean up
          }
        }
      });
    },
    []
  );

  const sendToHost = useCallback((msg: SyncMessage) => {
    const conn = hostConnRef.current;
    if (conn && conn.open) {
      try {
        conn.send(msg);
      } catch {
        // Handled by connection error/close listeners
      }
    }
  }, []);

  const applyBoardMutation = useCallback(
    (msg: SyncMessage) => {
      switch (msg.type) {
        case 'STROKE_UPSERT':
          syncBoardState((prev) =>
            updateBoardById(prev, msg.boardId, (page) => ({
              ...page,
              strokes: upsertById(page.strokes, msg.stroke),
            }))
          );
          break;
        case 'STROKE_REMOVE':
          syncBoardState((prev) =>
            updateBoardById(prev, msg.boardId, (page) => ({
              ...page,
              strokes: page.strokes.filter((s) => s.id !== msg.strokeId),
            }))
          );
          break;
        case 'SHAPE_UPSERT':
          syncBoardState((prev) =>
            updateBoardById(prev, msg.boardId, (page) => ({
              ...page,
              shapes: upsertById(page.shapes, msg.shape),
            }))
          );
          break;
        case 'SHAPE_REMOVE':
          syncBoardState((prev) =>
            updateBoardById(prev, msg.boardId, (page) => ({
              ...page,
              shapes: page.shapes.filter((s) => s.id !== msg.shapeId),
            }))
          );
          break;
        case 'TEXT_UPSERT':
          syncBoardState((prev) =>
            updateBoardById(prev, msg.boardId, (page) => ({
              ...page,
              textItems: upsertById(page.textItems, msg.textObj),
            }))
          );
          break;
        case 'TEXT_REMOVE':
          syncBoardState((prev) =>
            updateBoardById(prev, msg.boardId, (page) => ({
              ...page,
              textItems: page.textItems.filter((t) => t.id !== msg.textId),
            }))
          );
          break;
        case 'STICKY_UPSERT':
          syncBoardState((prev) =>
            updateBoardById(prev, msg.boardId, (page) => ({
              ...page,
              stickyNotes: upsertById(page.stickyNotes, msg.sticky),
            }))
          );
          break;
        case 'STICKY_REMOVE':
          syncBoardState((prev) =>
            updateBoardById(prev, msg.boardId, (page) => ({
              ...page,
              stickyNotes: page.stickyNotes.filter((s) => s.id !== msg.stickyId),
            }))
          );
          break;
        case 'BOARD_SIDE_NOTE_SET':
          syncBoardState((prev) =>
            updateBoardById(prev, msg.boardId, (page) => ({
              ...page,
              sideNote: msg.sideNote,
            }))
          );
          break;
        case 'MEDIA_ADD':
          syncBoardState((prev) =>
            updateBoardById(prev, msg.boardId, (page) => {
              let nextItems = page.mediaItems;
              for (const item of msg.items) {
                nextItems = upsertById(nextItems, item);
              }
              return { ...page, mediaItems: nextItems };
            })
          );
          break;
        case 'MEDIA_UPSERT':
          syncBoardState((prev) =>
            updateBoardById(prev, msg.boardId, (page) => ({
              ...page,
              strokes: msg.clearAnnotations ? [] : page.strokes,
              shapes: msg.clearAnnotations ? [] : page.shapes,
              textItems: msg.clearAnnotations ? [] : page.textItems,
              mediaItems: upsertById(page.mediaItems, msg.media),
            }))
          );
          break;
        case 'MEDIA_TRANSFORM':
          syncBoardState((prev) =>
            updateBoardById(prev, msg.boardId, (page) => {
              const exists = page.mediaItems.some((m) => m.id === msg.mediaId);
              if (!exists) return page;
              return {
                ...page,
                mediaItems: page.mediaItems.map((m) =>
                  m.id === msg.mediaId
                    ? {
                        ...m,
                        x: msg.x,
                        y: msg.y,
                        width: msg.width,
                        height: msg.height,
                      }
                    : m
                ),
              };
            })
          );
          break;
        case 'MEDIA_REMOVE':
          syncBoardState((prev) =>
            updateBoardById(prev, msg.boardId, (page) => ({
              ...page,
              mediaItems: page.mediaItems.filter((m) => m.id !== msg.mediaId),
            }))
          );
          break;
        case 'BOARD_PAGE_ADD':
          syncBoardState((prev) => {
            const exists = prev.boards.some((b) => b.id === msg.page.id);
            const boards = exists
              ? prev.boards
              : [...prev.boards, msg.page];
            return {
              boards,
              activeBoardId: msg.switchTo ? msg.page.id : prev.activeBoardId,
            };
          });
          break;
        case 'BOARD_PAGE_SELECT':
          syncBoardState((prev) => {
            if (!prev.boards.some((b) => b.id === msg.boardId)) return prev;
            return {
              ...prev,
              activeBoardId: msg.boardId,
            };
          });
          break;
        case 'BOARD_PAGE_DELETE':
          undoStacksRef.current.delete(msg.boardId);
          syncBoardState((prev) => {
            if (prev.boards.length <= 1) return prev;
            const idx = prev.boards.findIndex((b) => b.id === msg.boardId);
            if (idx === -1) return prev;
            const remaining = prev.boards.filter((b) => b.id !== msg.boardId);
            const nextActive =
              prev.activeBoardId === msg.boardId
                ? remaining[Math.max(0, idx - 1)].id
                : prev.activeBoardId;
            return {
              boards: remaining,
              activeBoardId: nextActive,
            };
          });
          break;
        case 'BOARD_PAGE_RENAME':
          syncBoardState((prev) =>
            updateBoardById(prev, msg.boardId, (page) => ({
              ...page,
              name: msg.name.trim() || page.name,
            }))
          );
          break;
        case 'BOARD_PAGE_STAR_SET':
          syncBoardState((prev) =>
            updateBoardById(prev, msg.boardId, (page) => ({
              ...page,
              starred: msg.starred,
            }))
          );
          break;
        case 'BOARD_BACKGROUND_SET':
          syncBoardState((prev) =>
            updateBoardById(prev, msg.boardId, (page) => ({
              ...page,
              backgroundStyle: msg.backgroundStyle,
            }))
          );
          break;
        case 'BOARD_CLEAR':
          undoStacksRef.current.delete(msg.boardId);
          syncBoardState((prev) =>
            updateBoardById(prev, msg.boardId, (page) => ({
              ...page,
              strokes: [],
              shapes: [],
              textItems: [],
              stickyNotes: [],
              mediaItems: msg.includeMedia ? [] : page.mediaItems,
            }))
          );
          break;
        case 'SESSION_RESTORE':
          undoStacksRef.current.clear();
          syncBoardState(() => normalizeBoardState(msg.state));
          break;
      }
    },
    [syncBoardState]
  );

  const handleHostIncomingMessage = useCallback(
    (senderId: string, raw: unknown) => {
      const msg = raw as SyncMessage;
      if (!msg || typeof msg !== 'object' || !('type' in msg)) return;

      if (msg.type === 'HELLO') {
        const cleanName = msg.userName.trim().slice(0, 28) || 'Student';
        const existingIdx = usersRef.current.findIndex((u) => u.id === senderId);
        const color =
          USER_BADGE_COLORS[usersRef.current.length % USER_BADGE_COLORS.length];

        const nextUser: PeerUser = {
          id: senderId,
          name: cleanName,
          color,
          isHost: false,
          isMicMuted: msg.isMicMuted ?? true,
          isCamOn: msg.isCamOn ?? false,
          joinedAt: Date.now(),
        };

        const updatedUsers =
          existingIdx === -1
            ? [...usersRef.current, nextUser]
            : usersRef.current.map((u) => (u.id === senderId ? nextUser : u));

        syncUsers(updatedUsers);

        const conn = guestConnsRef.current.get(senderId);
        if (conn && conn.open) {
          conn.send({
            type: 'FULL_SYNC',
            state: boardRef.current,
            chatMessages: chatRef.current,
            users: updatedUsers,
            roomCode: roomCodeRef.current,
            hostId: myUserIdRef.current,
          } satisfies SyncMessage);
        }

        const joinToast = `${cleanName} joined the board`;
        pushToast(joinToast, 'success');
        broadcastFromHost(
          { type: 'USERS_UPDATE', users: updatedUsers, toast: joinToast },
          senderId
        );
        return;
      }

      if (msg.type === 'MIC_STATE_SET') {
        const updatedUsers = usersRef.current.map((u) =>
          u.id === senderId ? { ...u, isMicMuted: msg.isMuted } : u
        );
        syncUsers(updatedUsers);
        broadcastFromHost(
          { type: 'MIC_STATE_SET', userId: senderId, isMuted: msg.isMuted },
          senderId
        );
        return;
      }

      if (msg.type === 'CAM_STATE_SET') {
        const updatedUsers = usersRef.current.map((u) =>
          u.id === senderId ? { ...u, isCamOn: msg.isCamOn } : u
        );
        syncUsers(updatedUsers);
        broadcastFromHost(
          { type: 'CAM_STATE_SET', userId: senderId, isCamOn: msg.isCamOn },
          senderId
        );
        return;
      }

      if (msg.type === 'BYE') {
        const departing = usersRef.current.find((u) => u.id === senderId);
        guestConnsRef.current.delete(senderId);
        if (departing) {
          const updatedUsers = usersRef.current.filter((u) => u.id !== senderId);
          syncUsers(updatedUsers);
          const leaveToast = `${departing.name} left the board`;
          pushToast(leaveToast, 'neutral');
          broadcastFromHost({
            type: 'USERS_UPDATE',
            users: updatedUsers,
            toast: leaveToast,
          });
        }
        return;
      }

      if (msg.type === 'LASER_POINT') {
        laserCallbackRef.current?.(msg.payload);
        broadcastFromHost(msg, senderId);
        return;
      }

      if (msg.type === 'CHAT_MESSAGE') {
        syncChatMessages((prev) => [...prev, msg.message]);
        chatCallbackRef.current?.(msg.message);
        broadcastFromHost(msg, senderId);
        return;
      }

      if (msg.type === 'PDF_PAGE_REQUEST') {
        const page = boardRef.current.boards.find((b) => b.id === msg.boardId);
        const targetMedia = page?.mediaItems.find((m) => m.id === msg.mediaId);
        if (!targetMedia) return;
        if (targetMedia.uploaderId === myUserIdRef.current) {
          pdfPageCallbackRef.current?.(
            msg.boardId,
            msg.mediaId,
            msg.targetPage,
            msg.clearAnnotations
          );
        } else if (targetMedia.uploaderId) {
          const uploaderConn = guestConnsRef.current.get(targetMedia.uploaderId);
          if (uploaderConn && uploaderConn.open) {
            uploaderConn.send(msg);
          }
        }
        return;
      }

      applyBoardMutation(msg);
      broadcastFromHost(msg, senderId);
    },
    [
      applyBoardMutation,
      broadcastFromHost,
      pushToast,
      syncChatMessages,
      syncUsers,
    ]
  );

  const handleGuestIncomingMessage = useCallback(
    (raw: unknown) => {
      const msg = raw as SyncMessage;
      if (!msg || typeof msg !== 'object' || !('type' in msg)) return;

      if (msg.type === 'FULL_SYNC') {
        undoStacksRef.current.clear();
        syncBoardState(() => normalizeBoardState(msg.state));
        syncChatMessages(() => msg.chatMessages || []);
        syncUsers(msg.users);
        setStatus('connected');
        setErrorMessage(null);
        return;
      }

      if (msg.type === 'USERS_UPDATE') {
        syncUsers(msg.users);
        if (msg.toast) {
          pushToast(
            msg.toast,
            msg.toast.includes('joined') ? 'success' : 'neutral'
          );
        }
        return;
      }

      if (msg.type === 'MIC_STATE_SET') {
        const updatedUsers = usersRef.current.map((u) =>
          u.id === msg.userId ? { ...u, isMicMuted: msg.isMuted } : u
        );
        syncUsers(updatedUsers);
        return;
      }

      if (msg.type === 'CAM_STATE_SET') {
        const updatedUsers = usersRef.current.map((u) =>
          u.id === msg.userId ? { ...u, isCamOn: msg.isCamOn } : u
        );
        syncUsers(updatedUsers);
        return;
      }

      if (msg.type === 'LASER_POINT') {
        laserCallbackRef.current?.(msg.payload);
        return;
      }

      if (msg.type === 'CHAT_MESSAGE') {
        syncChatMessages((prev) => [...prev, msg.message]);
        chatCallbackRef.current?.(msg.message);
        return;
      }

      if (msg.type === 'PDF_PAGE_REQUEST') {
        const page = boardRef.current.boards.find((b) => b.id === msg.boardId);
        const targetMedia = page?.mediaItems.find((m) => m.id === msg.mediaId);
        if (targetMedia?.uploaderId === myUserIdRef.current) {
          pdfPageCallbackRef.current?.(
            msg.boardId,
            msg.mediaId,
            msg.targetPage,
            msg.clearAnnotations
          );
        }
        return;
      }

      applyBoardMutation(msg);
    },
    [applyBoardMutation, pushToast, syncBoardState, syncChatMessages, syncUsers]
  );

  const cleanupPeer = useCallback(() => {
    if (reconnectTimerRef.current) {
      window.clearTimeout(reconnectTimerRef.current);
      reconnectTimerRef.current = null;
    }

    guestConnsRef.current.forEach((conn) => {
      try {
        conn.close();
      } catch {
        // ignore
      }
    });
    guestConnsRef.current.clear();

    if (hostConnRef.current) {
      try {
        hostConnRef.current.close();
      } catch {
        // ignore
      }
      hostConnRef.current = null;
    }

    if (peerRef.current) {
      try {
        peerRef.current.destroy();
      } catch {
        // ignore
      }
      peerRef.current = null;
    }
    setPeerInstance(null);
  }, []);

  const leaveRoom = useCallback(() => {
    intentionallyLeavingRef.current = true;
    if (!isHostRef.current && hostConnRef.current?.open) {
      try {
        hostConnRef.current.send({ type: 'BYE' } satisfies SyncMessage);
      } catch {
        // ignore
      }
    }
    cleanupPeer();
    setInRoom(false);
    setIsHost(false);
    isHostRef.current = false;
    setRoomCode('');
    roomCodeRef.current = '';
    setMyUserId('');
    myUserIdRef.current = '';
    syncUsers([]);
    syncChatMessages(() => []);
    syncBoardState(() => createInitialBoardState());
    undoStacksRef.current.clear();
    setStatus('idle');
    setErrorMessage(null);
  }, [cleanupPeer, syncBoardState, syncChatMessages, syncUsers]);

  const startHostPeer = useCallback(
    (
      displayName: string,
      code: string,
      initialState: BoardState,
      regenerateOnUnavailable: boolean
    ) => {
      intentionallyLeavingRef.current = false;
      cleanupPeer();

      const cleanName = displayName.trim().slice(0, 28) || 'Host';
      myNameRef.current = cleanName;
      const normalizedState =
        initialState.boards.length > 0
          ? normalizeBoardState(initialState)
          : createInitialBoardState();
      const hostPeerId = roomCodeToPeerId(code);

      setStatus('connecting');
      setErrorMessage(null);
      isHostRef.current = true;
      setIsHost(true);
      roomCodeRef.current = code;
      setRoomCode(code);

      const peer = new Peer(hostPeerId, {
        config: { iceServers: ICE_SERVERS },
      });
      peerRef.current = peer;
      setPeerInstance(peer);

      peer.on('call', (call) => {
        incomingCallCallbackRef.current?.(call);
      });

      peer.on('open', (id) => {
        myUserIdRef.current = id;
        setMyUserId(id);
        const hostUser: PeerUser = {
          id,
          name: cleanName,
          color: USER_BADGE_COLORS[0],
          isHost: true,
          isMicMuted: true,
          isCamOn: false,
          joinedAt: Date.now(),
        };
        syncUsers([hostUser]);
        syncChatMessages(() => []);
        boardRef.current = normalizedState;
        syncBoardState(() => normalizedState);
        undoStacksRef.current.clear();
        setInRoom(true);
        setStatus('connected');
        setErrorMessage(null);
      });

      peer.on('connection', (conn) => {
        guestConnsRef.current.set(conn.peer, conn);

        conn.on('data', (data) => {
          handleHostIncomingMessage(conn.peer, data);
        });

        const handleDisconnect = () => {
          const departing = usersRef.current.find((u) => u.id === conn.peer);
          guestConnsRef.current.delete(conn.peer);
          if (departing) {
            const updatedUsers = usersRef.current.filter(
              (u) => u.id !== conn.peer
            );
            syncUsers(updatedUsers);
            const leaveToast = `${departing.name} disconnected`;
            pushToast(leaveToast, 'neutral');
            broadcastFromHost({
              type: 'USERS_UPDATE',
              users: updatedUsers,
              toast: leaveToast,
            });
          }
        };

        conn.on('close', handleDisconnect);
        conn.on('error', handleDisconnect);
      });

      peer.on('disconnected', () => {
        if (intentionallyLeavingRef.current) return;
        setStatus('reconnecting');
        try {
          peer.reconnect();
        } catch {
          setStatus('error');
          setErrorMessage('Signaling connection lost. Please retry.');
        }
      });

      peer.on('error', (err) => {
        if (err.type === 'unavailable-id') {
          if (regenerateOnUnavailable) {
            startHostPeer(
              cleanName,
              generateRoomCode(),
              normalizedState,
              true
            );
            return;
          }
          cleanupPeer();
          setStatus('error');
          setErrorMessage(
            `Room ${code} is already active on the network. Wait a moment to rehost, or join it using the code above.`
          );
          return;
        }
        setStatus('error');
        setErrorMessage(
          err.message || 'Could not establish PeerJS room connection.'
        );
      });
    },
    [
      broadcastFromHost,
      cleanupPeer,
      handleHostIncomingMessage,
      pushToast,
      syncBoardState,
      syncChatMessages,
      syncUsers,
    ]
  );

  const createRoom = useCallback(
    (displayName: string) => {
      startHostPeer(
        displayName,
        generateRoomCode(),
        createInitialBoardState(),
        true
      );
    },
    [startHostPeer]
  );

  const rehostRoom = useCallback(
    (displayName: string, savedRoom: SavedRoomRecord) => {
      const targetCode = normalizeRoomCode(savedRoom.roomCode);
      const fallbackActiveId = savedRoom.boards[0]?.id || 'page-1';
      const activeBoardId =
        savedRoom.activeBoardId &&
        savedRoom.boards.some((b) => b.id === savedRoom.activeBoardId)
          ? savedRoom.activeBoardId
          : fallbackActiveId;

      startHostPeer(
        displayName,
        targetCode,
        {
          boards: savedRoom.boards,
          activeBoardId,
        },
        false
      );
    },
    [startHostPeer]
  );

  const joinRoom = useCallback(
    (displayName: string, rawCode: string) => {
      const normalizedCode = normalizeRoomCode(rawCode);
      if (!normalizedCode || normalizedCode.length < 7) {
        setStatus('error');
        setErrorMessage('Enter a valid room code (e.g., STUDY-4821).');
        return;
      }

      intentionallyLeavingRef.current = false;
      cleanupPeer();

      const cleanName = displayName.trim().slice(0, 28) || 'Student';
      myNameRef.current = cleanName;
      isHostRef.current = false;
      setIsHost(false);
      roomCodeRef.current = normalizedCode;
      setRoomCode(normalizedCode);
      setStatus('connecting');
      setErrorMessage(null);

      const peer = new Peer({
        config: { iceServers: ICE_SERVERS },
      });
      peerRef.current = peer;
      setPeerInstance(peer);

      peer.on('call', (call) => {
        incomingCallCallbackRef.current?.(call);
      });

      const connectToHost = () => {
        if (intentionallyLeavingRef.current || !peerRef.current) return;
        const hostPeerId = roomCodeToPeerId(normalizedCode);
        const conn = peer.connect(hostPeerId, { reliable: true });
        hostConnRef.current = conn;

        const timeout = window.setTimeout(() => {
          if (!conn.open && !intentionallyLeavingRef.current) {
            setStatus('error');
            setErrorMessage(
              'Host did not respond. Verify the room code and make sure the host is online.'
            );
          }
        }, 12000);

        conn.on('open', () => {
          window.clearTimeout(timeout);
          setInRoom(true);
          setStatus('connected');
          setErrorMessage(null);
          conn.send({
            type: 'HELLO',
            userName: cleanName,
            isMicMuted: true,
            isCamOn: false,
          } satisfies SyncMessage);
        });

        conn.on('data', (data) => {
          handleGuestIncomingMessage(data);
        });

        conn.on('close', () => {
          window.clearTimeout(timeout);
          if (intentionallyLeavingRef.current) return;
          setStatus('reconnecting');
          pushToast('Connection to host lost. Reconnecting...', 'warning');
          reconnectTimerRef.current = window.setTimeout(() => {
            if (
              !intentionallyLeavingRef.current &&
              peerRef.current &&
              !peerRef.current.destroyed
            ) {
              connectToHost();
            }
          }, 2000);
        });

        conn.on('error', () => {
          window.clearTimeout(timeout);
          if (intentionallyLeavingRef.current) return;
          setStatus('error');
          setErrorMessage('Failed to communicate with room host.');
        });
      };

      peer.on('open', (id) => {
        myUserIdRef.current = id;
        setMyUserId(id);
        connectToHost();
      });

      peer.on('disconnected', () => {
        if (intentionallyLeavingRef.current) return;
        setStatus('reconnecting');
        try {
          peer.reconnect();
        } catch {
          setStatus('error');
          setErrorMessage('Lost PeerJS signaling connection.');
        }
      });

      peer.on('error', (err) => {
        if (err.type === 'peer-unavailable') {
          setStatus('error');
          setErrorMessage(
            `Room ${normalizedCode} was not found or the host has left.`
          );
          return;
        }
        setStatus('error');
        setErrorMessage(err.message || 'PeerJS connection failed.');
      });
    },
    [cleanupPeer, handleGuestIncomingMessage, pushToast]
  );

  const pushUndoEntry = (boardId: string, entry: UndoEntry) => {
    const existing = undoStacksRef.current.get(boardId) || [];
    existing.push(entry);
    undoStacksRef.current.set(boardId, existing);
  };

  const dispatchAction = useCallback(
    (msg: SyncMessage) => {
      if (msg.type === 'PDF_PAGE_REQUEST') {
        if (isHostRef.current) {
          const page = boardRef.current.boards.find(
            (b) => b.id === msg.boardId
          );
          const targetMedia = page?.mediaItems.find(
            (m) => m.id === msg.mediaId
          );
          if (!targetMedia) return;
          if (targetMedia.uploaderId === myUserIdRef.current) {
            pdfPageCallbackRef.current?.(
              msg.boardId,
              msg.mediaId,
              msg.targetPage,
              msg.clearAnnotations
            );
          } else if (targetMedia.uploaderId) {
            const uploaderConn = guestConnsRef.current.get(
              targetMedia.uploaderId
            );
            if (uploaderConn?.open) {
              uploaderConn.send(msg);
            }
          }
        } else {
          sendToHost(msg);
        }
        return;
      }

      if (msg.type === 'LASER_POINT') {
        if (isHostRef.current) {
          broadcastFromHost(msg);
        } else {
          sendToHost(msg);
        }
        return;
      }

      if (msg.type === 'CHAT_MESSAGE') {
        syncChatMessages((prev) => [...prev, msg.message]);
        if (isHostRef.current) {
          broadcastFromHost(msg);
        } else {
          sendToHost(msg);
        }
        return;
      }

      applyBoardMutation(msg);
      if (isHostRef.current) {
        broadcastFromHost(msg);
      } else {
        sendToHost(msg);
      }
    },
    [applyBoardMutation, broadcastFromHost, sendToHost, syncChatMessages]
  );

  const commitStroke = useCallback(
    (boardId: string, stroke: StrokeObject, recordUndo = false) => {
      const msg: SyncMessage = { type: 'STROKE_UPSERT', boardId, stroke };
      if (recordUndo) {
        pushUndoEntry(boardId, {
          action: 'remove',
          kind: 'stroke',
          id: stroke.id,
        });
        dispatchAction(msg);
        return;
      }

      if (isHostRef.current) {
        boardRef.current = updateBoardById(boardRef.current, boardId, (p) => ({
          ...p,
          strokes: upsertById(p.strokes, stroke),
        }));
        broadcastFromHost(msg);
      } else {
        sendToHost(msg);
      }
    },
    [broadcastFromHost, dispatchAction, sendToHost]
  );

  const removeStroke = useCallback(
    (boardId: string, strokeId: string) => {
      dispatchAction({ type: 'STROKE_REMOVE', boardId, strokeId });
    },
    [dispatchAction]
  );

  const commitShape = useCallback(
    (boardId: string, shape: ShapeObject, recordUndo = false) => {
      if (recordUndo) {
        pushUndoEntry(boardId, {
          action: 'remove',
          kind: 'shape',
          id: shape.id,
        });
      }
      dispatchAction({ type: 'SHAPE_UPSERT', boardId, shape });
    },
    [dispatchAction]
  );

  const removeShape = useCallback(
    (boardId: string, shapeId: string, recordUndo = true) => {
      if (recordUndo) {
        const page = boardRef.current.boards.find((b) => b.id === boardId);
        const existing = page?.shapes.find((s) => s.id === shapeId);
        if (existing) {
          pushUndoEntry(boardId, {
            action: 'restore',
            kind: 'shape',
            item: existing,
          });
        }
      }
      dispatchAction({ type: 'SHAPE_REMOVE', boardId, shapeId });
    },
    [dispatchAction]
  );

  const commitText = useCallback(
    (boardId: string, textObj: TextObject, recordUndo = false) => {
      if (recordUndo) {
        pushUndoEntry(boardId, {
          action: 'remove',
          kind: 'text',
          id: textObj.id,
        });
      }
      dispatchAction({ type: 'TEXT_UPSERT', boardId, textObj });
    },
    [dispatchAction]
  );

  const removeText = useCallback(
    (boardId: string, textId: string) => {
      dispatchAction({ type: 'TEXT_REMOVE', boardId, textId });
    },
    [dispatchAction]
  );

  const upsertStickyNote = useCallback(
    (boardId: string, sticky: StickyNoteObject, recordUndo = false) => {
      if (recordUndo) {
        pushUndoEntry(boardId, {
          action: 'remove',
          kind: 'sticky',
          id: sticky.id,
        });
      }
      dispatchAction({ type: 'STICKY_UPSERT', boardId, sticky });
    },
    [dispatchAction]
  );

  const removeStickyNote = useCallback(
    (boardId: string, stickyId: string, recordUndo = true) => {
      if (recordUndo) {
        const page = boardRef.current.boards.find((b) => b.id === boardId);
        const existing = page?.stickyNotes.find((s) => s.id === stickyId);
        if (existing) {
          pushUndoEntry(boardId, {
            action: 'restore',
            kind: 'sticky',
            item: existing,
          });
        }
      }
      dispatchAction({ type: 'STICKY_REMOVE', boardId, stickyId });
    },
    [dispatchAction]
  );

  const setBoardSideNote = useCallback(
    (boardId: string, content: string) => {
      const sideNote: SideNoteData = {
        content,
        updatedAt: Date.now(),
        updatedBy: myNameRef.current || 'Student',
      };
      dispatchAction({ type: 'BOARD_SIDE_NOTE_SET', boardId, sideNote });
    },
    [dispatchAction]
  );

  const undoLastAction = useCallback(
    (boardId: string) => {
      const stack = undoStacksRef.current.get(boardId);
      const page = boardRef.current.boards.find((b) => b.id === boardId);
      if (!stack || !page) return false;

      while (stack.length > 0) {
        const last = stack.pop();
        if (!last) break;

        if (last.action === 'restore') {
          if (
            last.kind === 'shape' &&
            !page.shapes.some((s) => s.id === last.item.id)
          ) {
            dispatchAction({
              type: 'SHAPE_UPSERT',
              boardId,
              shape: last.item,
            });
            return true;
          }
          if (
            last.kind === 'sticky' &&
            !page.stickyNotes.some((s) => s.id === last.item.id)
          ) {
            dispatchAction({
              type: 'STICKY_UPSERT',
              boardId,
              sticky: last.item,
            });
            return true;
          }
          continue;
        }

        if (last.kind === 'stroke') {
          if (page.strokes.some((s) => s.id === last.id)) {
            dispatchAction({
              type: 'STROKE_REMOVE',
              boardId,
              strokeId: last.id,
            });
            return true;
          }
        } else if (last.kind === 'shape') {
          if (page.shapes.some((s) => s.id === last.id)) {
            dispatchAction({
              type: 'SHAPE_REMOVE',
              boardId,
              shapeId: last.id,
            });
            return true;
          }
        } else if (last.kind === 'text') {
          if (page.textItems.some((t) => t.id === last.id)) {
            dispatchAction({ type: 'TEXT_REMOVE', boardId, textId: last.id });
            return true;
          }
        } else if (last.kind === 'sticky') {
          if (page.stickyNotes.some((s) => s.id === last.id)) {
            dispatchAction({
              type: 'STICKY_REMOVE',
              boardId,
              stickyId: last.id,
            });
            return true;
          }
        }
      }
      return false;
    },
    [dispatchAction]
  );

  const addMediaItems = useCallback(
    (boardId: string, items: MediaObject[]) => {
      if (items.length === 0) return;
      dispatchAction({ type: 'MEDIA_ADD', boardId, items });
    },
    [dispatchAction]
  );

  const upsertMedia = useCallback(
    (boardId: string, media: MediaObject, clearAnnotations = false) => {
      if (clearAnnotations) {
        undoStacksRef.current.delete(boardId);
      }
      dispatchAction({
        type: 'MEDIA_UPSERT',
        boardId,
        media,
        clearAnnotations,
      });
    },
    [dispatchAction]
  );

  const transformMedia = useCallback(
    (
      boardId: string,
      mediaId: string,
      x: number,
      y: number,
      width: number,
      height: number
    ) => {
      dispatchAction({
        type: 'MEDIA_TRANSFORM',
        boardId,
        mediaId,
        x,
        y,
        width,
        height,
      });
    },
    [dispatchAction]
  );

  const removeMediaItem = useCallback(
    (boardId: string, mediaId: string) => {
      dispatchAction({ type: 'MEDIA_REMOVE', boardId, mediaId });
    },
    [dispatchAction]
  );

  const requestPdfPage = useCallback(
    (
      boardId: string,
      mediaId: string,
      targetPage: number,
      clearAnnotations: boolean
    ) => {
      dispatchAction({
        type: 'PDF_PAGE_REQUEST',
        boardId,
        mediaId,
        targetPage,
        clearAnnotations,
      });
    },
    [dispatchAction]
  );

  const addBoardPage = useCallback(
    (switchTo = true) => {
      const existingNames = new Set(
        boardRef.current.boards.map((b) => b.name.trim())
      );
      let nextNum = boardRef.current.boards.length + 1;
      while (existingNames.has(`Page ${nextNum}`)) {
        nextNum++;
      }
      const newPage = createBoardPage(
        uid('page'),
        `Page ${nextNum}`,
        'blank'
      );
      dispatchAction({ type: 'BOARD_PAGE_ADD', page: newPage, switchTo });
      return newPage;
    },
    [dispatchAction]
  );

  const selectBoardPage = useCallback(
    (boardId: string) => {
      dispatchAction({ type: 'BOARD_PAGE_SELECT', boardId });
    },
    [dispatchAction]
  );

  const deleteBoardPage = useCallback(
    (boardId: string) => {
      if (boardRef.current.boards.length <= 1) return;
      dispatchAction({ type: 'BOARD_PAGE_DELETE', boardId });
    },
    [dispatchAction]
  );

  const renameBoardPage = useCallback(
    (boardId: string, name: string) => {
      const clean = name.trim().slice(0, 40);
      if (!clean) return;
      dispatchAction({ type: 'BOARD_PAGE_RENAME', boardId, name: clean });
    },
    [dispatchAction]
  );

  const toggleBoardStar = useCallback(
    (boardId: string, starred: boolean) => {
      dispatchAction({ type: 'BOARD_PAGE_STAR_SET', boardId, starred });
    },
    [dispatchAction]
  );

  const setBoardBackground = useCallback(
    (boardId: string, backgroundStyle: BackgroundStyle) => {
      dispatchAction({
        type: 'BOARD_BACKGROUND_SET',
        boardId,
        backgroundStyle,
      });
    },
    [dispatchAction]
  );

  const clearBoard = useCallback(
    (boardId: string, includeMedia = false) => {
      dispatchAction({ type: 'BOARD_CLEAR', boardId, includeMedia });
    },
    [dispatchAction]
  );

  const restoreSession = useCallback(
    (state: BoardState) => {
      dispatchAction({ type: 'SESSION_RESTORE', state });
    },
    [dispatchAction]
  );

  const emitLaserPoint = useCallback(
    (payload: LaserPointPacket) => {
      dispatchAction({ type: 'LASER_POINT', payload });
    },
    [dispatchAction]
  );

  const sendChatMessage = useCallback(
    (text: string) => {
      const clean = text.trim();
      if (!clean) return;
      const me = usersRef.current.find((u) => u.id === myUserIdRef.current);
      const message: ChatMessage = {
        id: uid('msg'),
        userId: myUserIdRef.current || 'local',
        userName: me?.name || myNameRef.current || 'Student',
        userColor: me?.color || USER_BADGE_COLORS[0],
        text: clean,
        createdAt: Date.now(),
      };
      dispatchAction({ type: 'CHAT_MESSAGE', message });
    },
    [dispatchAction]
  );

  const syncMicState = useCallback(
    (isMuted: boolean) => {
      const uidLocal = myUserIdRef.current;
      if (!uidLocal) return;
      const updatedUsers = usersRef.current.map((u) =>
        u.id === uidLocal ? { ...u, isMicMuted: isMuted } : u
      );
      syncUsers(updatedUsers);
      const msg: SyncMessage = {
        type: 'MIC_STATE_SET',
        userId: uidLocal,
        isMuted,
      };
      if (isHostRef.current) {
        broadcastFromHost(msg);
      } else {
        sendToHost(msg);
      }
    },
    [broadcastFromHost, sendToHost, syncUsers]
  );

  const syncCamState = useCallback(
    (isCamOn: boolean) => {
      const uidLocal = myUserIdRef.current;
      if (!uidLocal) return;
      const updatedUsers = usersRef.current.map((u) =>
        u.id === uidLocal ? { ...u, isCamOn } : u
      );
      syncUsers(updatedUsers);
      const msg: SyncMessage = {
        type: 'CAM_STATE_SET',
        userId: uidLocal,
        isCamOn,
      };
      if (isHostRef.current) {
        broadcastFromHost(msg);
      } else {
        sendToHost(msg);
      }
    },
    [broadcastFromHost, sendToHost, syncUsers]
  );

  useEffect(() => {
    return () => {
      intentionallyLeavingRef.current = true;
      cleanupPeer();
    };
  }, [cleanupPeer]);

  return {
    inRoom,
    isHost,
    roomCode,
    myUserId,
    myName: myNameRef.current,
    peerInstance,
    users,
    boardState,
    chatMessages,
    status,
    errorMessage,
    toasts,
    pushToast,
    dismissToast,
    createRoom,
    rehostRoom,
    joinRoom,
    leaveRoom,
    syncMicState,
    syncCamState,
    commitStroke,
    removeStroke,
    commitShape,
    removeShape,
    commitText,
    removeText,
    upsertStickyNote,
    removeStickyNote,
    setBoardSideNote,
    undoLastAction,
    addMediaItems,
    upsertMedia,
    transformMedia,
    removeMediaItem,
    requestPdfPage,
    addBoardPage,
    selectBoardPage,
    deleteBoardPage,
    renameBoardPage,
    toggleBoardStar,
    setBoardBackground,
    clearBoard,
    restoreSession,
    emitLaserPoint,
    sendChatMessage,
  };
}
