import { useCallback, useEffect, useRef, useState } from 'react';
import { Minimize, X } from 'lucide-react';
import type { MediaConnection } from 'peerjs';
import {
  ActiveSpeakerOverlay,
  RemoteAudioPlayers,
} from './components/ActiveSpeakerOverlay';
import { BottomToolbar } from './components/BottomToolbar';
import { ChatDrawer } from './components/ChatDrawer';
import { LobbyScreen } from './components/LobbyScreen';
import { PageStrip } from './components/PageStrip';
import { SideNotepadDrawer } from './components/SideNotepadDrawer';
import { TopBar } from './components/TopBar';
import { UsersDrawer } from './components/UsersDrawer';
import { VideoTilesOverlay } from './components/VideoTilesOverlay';
import {
  WhiteboardCanvas,
  type WhiteboardCanvasHandle,
} from './components/WhiteboardCanvas';
import { usePeerRoom } from './hooks/usePeerRoom';
import { useVideoChat } from './hooks/useVideoChat';
import { useVoiceChat } from './hooks/useVoiceChat';
import {
  INK_COLORS,
  USER_BADGE_COLORS,
  type BoardPage,
  type BoardState,
  type MediaObject,
  type ShapeType,
  type ToolType,
} from './types/whiteboard';
import {
  compressImageFile,
  loadPdfDocument,
  type PDFDocumentProxy,
  renderPdfPageToJpeg,
  uid,
} from './utils/mediaProcessor';
import { exportBoardsToPdf } from './utils/pdfExporter';
import {
  deleteSavedRoom,
  getAllSavedRooms,
  renameSavedRoom,
  saveRoom,
  type SavedRoomRecord,
} from './utils/savedRoomsDb';

const NAME_STORAGE_KEY = 'studyboard_display_name';

export default function App() {
  const [savedName, setSavedName] = useState(() => {
    try {
      return localStorage.getItem(NAME_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  const persistDisplayName = useCallback((name: string) => {
    const trimmed = name.trim();
    setSavedName(trimmed);
    try {
      localStorage.setItem(NAME_STORAGE_KEY, trimmed);
    } catch {
      // ignore storage errors
    }
  }, []);

  const [initialRoomCode] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('room')?.toUpperCase() || '';
    } catch {
      return '';
    }
  });

  const [activeTool, setActiveTool] = useState<ToolType>('pen');
  const [lastShape, setLastShape] = useState<ShapeType>('rect');
  const [inkColor, setInkColor] = useState<string>(INK_COLORS[0].hex);
  const [penSize, setPenSize] = useState<number>(4);
  const [highlighterSize, setHighlighterSize] = useState<number>(24);
  const [shapeSize, setShapeSize] = useState<number>(3);
  const [eraserSize, setEraserSize] = useState<number>(24);
  const [scale, setScale] = useState<number>(1);
  const [selectedMediaId, setSelectedMediaId] = useState<string | null>(null);
  const [selectedShapeId, setSelectedShapeId] = useState<string | null>(null);
  const [usersDrawerOpen, setUsersDrawerOpen] = useState(false);
  const [chatDrawerOpen, setChatDrawerOpen] = useState(false);
  const [unreadChatCount, setUnreadChatCount] = useState(0);
  const [copiedCode, setCopiedCode] = useState(false);
  const [clearModalOpen, setClearModalOpen] = useState(false);
  const [clearInkOnPageChange, setClearInkOnPageChange] = useState(false);
  const [isRenderingPage, setIsRenderingPage] = useState(false);
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [sideNotepadOpen, setSideNotepadOpen] = useState(false);
  const [isFocusMode, setIsFocusMode] = useState(false);
  const [savedRooms, setSavedRooms] = useState<SavedRoomRecord[]>([]);
  const [isRoomSaved, setIsRoomSaved] = useState(false);
  const [savedRoomName, setSavedRoomName] = useState('');
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [saveNameDraft, setSaveNameDraft] = useState('');
  const [unsaveModalOpen, setUnsaveModalOpen] = useState(false);
  const [isSavingRoomOp, setIsSavingRoomOp] = useState(false);

  const canvasRef = useRef<WhiteboardCanvasHandle | null>(null);
  const pdfDocsRef = useRef<Map<string, PDFDocumentProxy>>(new Map());
  const boardStateRef = useRef<BoardState | null>(null);
  const chatOpenRef = useRef(false);
  const autoSaveTimerRef = useRef<number | null>(null);
  const skipNextAutoSaveRef = useRef(false);
  const isRoomSavedRef = useRef(false);
  const savedRoomNameRef = useRef('');
  const roomCodeRef = useRef('');
  const isHostRef = useRef(false);

  useEffect(() => {
    chatOpenRef.current = chatDrawerOpen;
    if (chatDrawerOpen) {
      setUnreadChatCount(0);
    }
  }, [chatDrawerOpen]);

  const handleRemotePdfPageRequestRef = useRef<
    (
      boardId: string,
      mediaId: string,
      targetPage: number,
      clearAnnotations: boolean
    ) => void
  >(() => {});

  const incomingCallHandlerRef = useRef<(call: MediaConnection) => void>(
    () => {}
  );

  const {
    inRoom,
    isHost,
    roomCode,
    myUserId,
    myName,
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
  } = usePeerRoom({
    onPdfPageRequested: (boardId, mediaId, targetPage, clearAnnotations) => {
      handleRemotePdfPageRequestRef.current(
        boardId,
        mediaId,
        targetPage,
        clearAnnotations
      );
    },
    onRemoteLaserPoint: (packet) => {
      canvasRef.current?.pushRemoteLaserPoint(packet);
    },
    onRemoteChatMessage: () => {
      if (!chatOpenRef.current) {
        setUnreadChatCount((prev) => prev + 1);
      }
    },
    onIncomingCall: (call) => {
      incomingCallHandlerRef.current(call);
    },
  });

  const {
    isMuted: isMicMuted,
    isRequestingMic,
    remoteStreams,
    activeSpeakers,
    toggleMic,
    handleIncomingCall,
  } = useVoiceChat({
    inRoom,
    peer: peerInstance,
    myUserId,
    myName,
    users,
    onSyncMicState: syncMicState,
    onToast: pushToast,
  });

  const {
    isCamOn,
    isRequestingCam,
    facingMode,
    localVideoStream,
    remoteVideoStreams,
    toggleCamera,
    flipCamera,
    handleIncomingVideoCall,
  } = useVideoChat({
    inRoom,
    peer: peerInstance,
    myUserId,
    myName,
    users,
    onSyncCamState: syncCamState,
    onToast: pushToast,
  });

  useEffect(() => {
    incomingCallHandlerRef.current = (call: MediaConnection) => {
      handleIncomingCall(call);
      handleIncomingVideoCall(call);
    };
  }, [handleIncomingCall, handleIncomingVideoCall]);

  boardStateRef.current = boardState;
  isRoomSavedRef.current = isRoomSaved;
  savedRoomNameRef.current = savedRoomName;
  roomCodeRef.current = roomCode;
  isHostRef.current = isHost;

  const refreshSavedRooms = useCallback(async () => {
    try {
      const list = await getAllSavedRooms();
      setSavedRooms(list);
    } catch (err) {
      pushToast(
        err instanceof Error
          ? err.message
          : 'Could not load saved rooms from device storage.',
        'error'
      );
    }
  }, [pushToast]);

  useEffect(() => {
    if (!inRoom) {
      void refreshSavedRooms();
    }
  }, [inRoom, refreshSavedRooms]);

  // Debounced auto-save to IndexedDB while Save Room is ON
  useEffect(() => {
    if (!inRoom || !isRoomSaved || !roomCode) {
      return;
    }

    if (skipNextAutoSaveRef.current) {
      skipNextAutoSaveRef.current = false;
      return;
    }

    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
    }

    autoSaveTimerRef.current = window.setTimeout(() => {
      autoSaveTimerRef.current = null;
      const currentState = boardStateRef.current;
      if (!currentState || !isRoomSavedRef.current || !roomCodeRef.current) {
        return;
      }
      void saveRoom({
        roomCode: roomCodeRef.current,
        roomName:
          savedRoomNameRef.current || `Study Room (${roomCodeRef.current})`,
        boards: currentState.boards,
        activeBoardId: currentState.activeBoardId,
        lastSavedAt: Date.now(),
        role: isHostRef.current ? 'host' : 'guest',
      }).catch((err) => {
        pushToast(
          err instanceof Error
            ? err.message
            : 'Auto-save to local storage failed.',
          'error'
        );
      });
    }, 1000);

    return () => {
      if (autoSaveTimerRef.current !== null) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [boardState, inRoom, isRoomSaved, pushToast, roomCode]);

  // Flush pending auto-save immediately if app goes to background
  useEffect(() => {
    const flushPendingSave = () => {
      if (
        autoSaveTimerRef.current !== null &&
        isRoomSavedRef.current &&
        roomCodeRef.current &&
        boardStateRef.current
      ) {
        window.clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
        void saveRoom({
          roomCode: roomCodeRef.current,
          roomName:
            savedRoomNameRef.current || `Study Room (${roomCodeRef.current})`,
          boards: boardStateRef.current.boards,
          activeBoardId: boardStateRef.current.activeBoardId,
          lastSavedAt: Date.now(),
          role: isHostRef.current ? 'host' : 'guest',
        }).catch(() => {
          // ignore background flush errors
        });
      }
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        flushPendingSave();
      }
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', flushPendingSave);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', flushPendingSave);
    };
  }, []);

  const activePage: BoardPage =
    boardState.boards.find((b) => b.id === boardState.activeBoardId) ||
    boardState.boards[0];

  useEffect(() => {
    const items = activePage.mediaItems;
    if (items.length === 0) {
      if (selectedMediaId !== null) {
        setSelectedMediaId(null);
      }
      if (activeTool === 'moveMedia' && activePage.shapes.length === 0) {
        setActiveTool('pen');
      }
    } else if (!selectedMediaId || !items.some((m) => m.id === selectedMediaId)) {
      setSelectedMediaId(items[items.length - 1].id);
    }
  }, [
    activePage.id,
    activePage.mediaItems,
    activePage.shapes.length,
    activeTool,
    selectedMediaId,
  ]);

  // Clear shape selection when switching pages, switching tools, or if removed remotely
  useEffect(() => {
    setSelectedShapeId(null);
  }, [activePage.id]);

  useEffect(() => {
    if (activeTool !== 'moveMedia' && selectedShapeId !== null) {
      setSelectedShapeId(null);
    }
  }, [activeTool, selectedShapeId]);

  useEffect(() => {
    if (
      selectedShapeId &&
      !activePage.shapes.some((s) => s.id === selectedShapeId)
    ) {
      setSelectedShapeId(null);
    }
  }, [activePage.shapes, selectedShapeId]);

  const activeMediaIndex = (() => {
    const items = activePage.mediaItems;
    if (items.length === 0) return -1;
    const idx = items.findIndex((m) => m.id === selectedMediaId);
    return idx >= 0 ? idx : items.length - 1;
  })();

  const activeMedia =
    activeMediaIndex >= 0 ? activePage.mediaItems[activeMediaIndex] : null;

  const selectedShape =
    activeTool === 'moveMedia' && selectedShapeId
      ? activePage.shapes.find((s) => s.id === selectedShapeId) || null
      : null;

  const renderAndBroadcastPdfPage = useCallback(
    async (
      boardId: string,
      mediaId: string,
      targetPage: number,
      clearAnnotations: boolean
    ) => {
      const page = boardStateRef.current?.boards.find((b) => b.id === boardId);
      const currentMedia = page?.mediaItems.find((m) => m.id === mediaId);
      if (!currentMedia || !currentMedia.pdfDocId) return;

      const activePdf = pdfDocsRef.current.get(currentMedia.pdfDocId);
      if (!activePdf) return;

      try {
        setIsRenderingPage(true);
        const rendered = await renderPdfPageToJpeg(activePdf, targetPage);
        const aspect = rendered.width / Math.max(1, rendered.height);
        const preservedWidth = currentMedia.width;
        const nextHeight = Math.round(preservedWidth / aspect);

        upsertMedia(
          boardId,
          {
            ...currentMedia,
            src: rendered.dataUrl,
            naturalWidth: rendered.width,
            naturalHeight: rendered.height,
            height: nextHeight,
            page: targetPage,
            totalPages: activePdf.numPages,
          },
          clearAnnotations
        );
      } catch (err) {
        pushToast(
          err instanceof Error ? err.message : 'Failed to render PDF page.',
          'error'
        );
      } finally {
        setIsRenderingPage(false);
      }
    },
    [pushToast, upsertMedia]
  );

  useEffect(() => {
    handleRemotePdfPageRequestRef.current = renderAndBroadcastPdfPage;
  }, [renderAndBroadcastPdfPage]);

  const handleCreateRoom = (name: string) => {
    const trimmed = name.trim();
    persistDisplayName(trimmed);
    setIsRoomSaved(false);
    setSavedRoomName('');
    setSaveModalOpen(false);
    setUnsaveModalOpen(false);
    createRoom(trimmed);
  };

  const handleJoinRoom = (name: string, code: string) => {
    const trimmed = name.trim();
    persistDisplayName(trimmed);
    setIsRoomSaved(false);
    setSavedRoomName('');
    setSaveModalOpen(false);
    setUnsaveModalOpen(false);
    joinRoom(trimmed, code);
  };

  const handleOpenSavedRoom = (name: string, savedRoom: SavedRoomRecord) => {
    const trimmed = name.trim();
    persistDisplayName(trimmed);
    skipNextAutoSaveRef.current = true;
    setIsRoomSaved(true);
    setSavedRoomName(savedRoom.roomName);
    setSaveModalOpen(false);
    setUnsaveModalOpen(false);
    rehostRoom(trimmed, savedRoom);
  };

  const handleRenameSavedRoom = async (code: string, newName: string) => {
    try {
      const updated = await renameSavedRoom(code, newName);
      if (updated) {
        setSavedRooms((prev) =>
          prev.map((r) => (r.roomCode === updated.roomCode ? updated : r))
        );
        pushToast(`Renamed room to "${updated.roomName}"`, 'success');
      }
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Failed to rename saved room.',
        'error'
      );
    }
  };

  const handleDeleteSavedRoom = async (code: string) => {
    try {
      await deleteSavedRoom(code);
      setSavedRooms((prev) => prev.filter((r) => r.roomCode !== code));
      pushToast('Removed from Saved Rooms', 'neutral');
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Failed to delete saved room.',
        'error'
      );
    }
  };

  const handleToggleSaveRoom = () => {
    if (isRoomSaved) {
      setUnsaveModalOpen(true);
    } else {
      setSaveNameDraft(
        savedRoomName ||
          (activePage.name !== 'Page 1' ? activePage.name : '')
      );
      setSaveModalOpen(true);
    }
  };

  const handleConfirmSaveRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomCode || isSavingRoomOp) return;
    const finalName =
      saveNameDraft.trim().slice(0, 60) || `Study Room (${roomCode})`;
    setIsSavingRoomOp(true);
    try {
      await saveRoom({
        roomCode,
        roomName: finalName,
        boards: boardState.boards,
        activeBoardId: boardState.activeBoardId,
        lastSavedAt: Date.now(),
        role: isHost ? 'host' : 'guest',
      });
      skipNextAutoSaveRef.current = true;
      setIsRoomSaved(true);
      setSavedRoomName(finalName);
      setSaveModalOpen(false);
      pushToast(`Saved "${finalName}" to this device`, 'success');
      void refreshSavedRooms();
    } catch (err) {
      pushToast(
        err instanceof Error
          ? err.message
          : 'Could not save room to device storage.',
        'error'
      );
    } finally {
      setIsSavingRoomOp(false);
    }
  };

  const handleConfirmUnsaveRoom = async () => {
    if (!roomCode || isSavingRoomOp) return;
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    setIsSavingRoomOp(true);
    try {
      await deleteSavedRoom(roomCode);
      setIsRoomSaved(false);
      setSavedRoomName('');
      setUnsaveModalOpen(false);
      pushToast('Removed from Saved Rooms (now temporary)', 'neutral');
      void refreshSavedRooms();
    } catch (err) {
      pushToast(
        err instanceof Error
          ? err.message
          : 'Could not remove saved room from storage.',
        'error'
      );
    } finally {
      setIsSavingRoomOp(false);
    }
  };

  const handleLeaveRoom = async () => {
    if (autoSaveTimerRef.current !== null) {
      window.clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    if (isRoomSaved && roomCode) {
      try {
        await saveRoom({
          roomCode,
          roomName: savedRoomName || `Study Room (${roomCode})`,
          boards: boardState.boards,
          activeBoardId: boardState.activeBoardId,
          lastSavedAt: Date.now(),
          role: isHost ? 'host' : 'guest',
        });
      } catch {
        // ignore final save failure on leave
      }
    }

    pdfDocsRef.current.clear();
    setSelectedMediaId(null);
    setSelectedShapeId(null);
    setUsersDrawerOpen(false);
    setChatDrawerOpen(false);
    setSideNotepadOpen(false);
    setIsFocusMode(false);
    setUnreadChatCount(0);
    setClearModalOpen(false);
    setSaveModalOpen(false);
    setUnsaveModalOpen(false);
    setIsRoomSaved(false);
    setSavedRoomName('');
    leaveRoom();
  };

  useEffect(() => {
    if (!isFocusMode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsFocusMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFocusMode]);

  const handleCopyCode = async () => {
    if (!roomCode) return;
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopiedCode(true);
      pushToast(`Copied room code ${roomCode}`, 'success');
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      pushToast(`Room code: ${roomCode}`, 'neutral');
    }
  };

  const handleShareRoom = async () => {
    if (!roomCode) return;
    const shareUrl = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(roomCode)}`;
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: 'Join my StudyBoard room',
          text: `Join my StudyBoard study session with code ${roomCode}`,
          url: shareUrl,
        });
        return;
      } catch {
        // User cancelled or share unsupported
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      pushToast('Invite link copied to clipboard', 'success');
    } catch {
      pushToast(`Share code: ${roomCode}`, 'neutral');
    }
  };

  const handleUploadFiles = async (files: File[]) => {
    const validFiles = files.filter(
      (file) =>
        file.type === 'application/pdf' ||
        file.name.toLowerCase().endsWith('.pdf') ||
        file.type.startsWith('image/')
    );

    if (validFiles.length === 0) {
      pushToast('Please choose image or PDF files.', 'warning');
      return;
    }

    const center = canvasRef.current?.getViewportCenterWorld() || {
      x: 0,
      y: 0,
    };

    const targetBoardId = activePage.id;
    const existingCount = activePage.mediaItems.length;
    const newItems: MediaObject[] = [];

    try {
      setIsRenderingPage(true);

      for (let i = 0; i < validFiles.length; i++) {
        const file = validFiles[i];
        const isPdf =
          file.type === 'application/pdf' ||
          file.name.toLowerCase().endsWith('.pdf');

        const staggerIdx = existingCount + i;
        const offsetStep = staggerIdx === 0 ? 0 : (staggerIdx % 7) * 32 - 32;

        if (!isPdf) {
          const compressed = await compressImageFile(file);
          const displayWidth = Math.min(680, compressed.width);
          const displayHeight = Math.round(
            displayWidth * (compressed.height / Math.max(1, compressed.width))
          );

          newItems.push({
            id: uid('img'),
            type: 'image',
            src: compressed.dataUrl,
            fileName: compressed.fileName,
            x: Math.round(center.x - displayWidth / 2 + offsetStep),
            y: Math.round(center.y - displayHeight / 2 + offsetStep),
            width: displayWidth,
            height: displayHeight,
            naturalWidth: compressed.width,
            naturalHeight: compressed.height,
            uploaderId: myUserId,
          });
        } else {
          const pdfDoc = await loadPdfDocument(file);
          const pdfDocId = uid('pdfdoc');
          pdfDocsRef.current.set(pdfDocId, pdfDoc);

          const firstPage = await renderPdfPageToJpeg(pdfDoc, 1);
          const displayWidth = Math.min(720, firstPage.width);
          const displayHeight = Math.round(
            displayWidth * (firstPage.height / Math.max(1, firstPage.width))
          );

          newItems.push({
            id: uid('pdf'),
            type: 'pdf-page',
            src: firstPage.dataUrl,
            fileName: file.name || 'document.pdf',
            x: Math.round(center.x - displayWidth / 2 + offsetStep),
            y: Math.round(center.y - displayHeight / 2 + offsetStep),
            width: displayWidth,
            height: displayHeight,
            naturalWidth: firstPage.width,
            naturalHeight: firstPage.height,
            pdfDocId,
            page: 1,
            totalPages: pdfDoc.numPages,
            uploaderId: myUserId,
          });
        }
      }

      if (newItems.length > 0) {
        addMediaItems(targetBoardId, newItems);
        const latest = newItems[newItems.length - 1];
        setSelectedMediaId(latest.id);
        canvasRef.current?.centerOnMedia(latest);

        if (newItems.length === 1) {
          if (latest.type === 'pdf-page') {
            pushToast(
              `Loaded PDF (${latest.totalPages} ${latest.totalPages === 1 ? 'page' : 'pages'})`,
              'success'
            );
          } else {
            pushToast('Image added to board', 'success');
          }
        } else {
          pushToast(`Added ${newItems.length} study items to board`, 'success');
        }
      }
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Failed to load study material.',
        'error'
      );
    } finally {
      setIsRenderingPage(false);
    }
  };

  const handleFlipPdfPage = (delta: number) => {
    if (!activeMedia || activeMedia.type !== 'pdf-page') return;
    const current = activeMedia.page || 1;
    const total = activeMedia.totalPages || 1;
    const target = Math.max(1, Math.min(total, current + delta));
    if (target === current) return;

    if (
      activeMedia.pdfDocId &&
      pdfDocsRef.current.has(activeMedia.pdfDocId)
    ) {
      renderAndBroadcastPdfPage(
        activePage.id,
        activeMedia.id,
        target,
        clearInkOnPageChange
      );
    } else if (isHost) {
      requestPdfPage(
        activePage.id,
        activeMedia.id,
        target,
        clearInkOnPageChange
      );
    }
  };

  const handleRemoveMedia = () => {
    if (!activeMedia) return;
    if (activeMedia.pdfDocId) {
      pdfDocsRef.current.delete(activeMedia.pdfDocId);
    }
    const removedId = activeMedia.id;
    const remaining = activePage.mediaItems.filter((m) => m.id !== removedId);
    removeMediaItem(activePage.id, removedId);
    setSelectedMediaId(
      remaining.length > 0 ? remaining[remaining.length - 1].id : null
    );
    if (remaining.length === 0 && activePage.shapes.length === 0 && activeTool === 'moveMedia') {
      setActiveTool('pen');
    }
    pushToast('Removed selected media', 'neutral');
  };

  const handleCycleMedia = () => {
    if (activePage.mediaItems.length <= 1) return;
    const nextIndex = (activeMediaIndex + 1) % activePage.mediaItems.length;
    setSelectedMediaId(activePage.mediaItems[nextIndex].id);
  };

  const handleDeleteSelectedShape = useCallback(() => {
    if (!selectedShapeId) return;
    if (!activePage.shapes.some((s) => s.id === selectedShapeId)) {
      setSelectedShapeId(null);
      return;
    }
    removeShape(activePage.id, selectedShapeId, true);
    setSelectedShapeId(null);
    pushToast('Shape removed', 'neutral');
  }, [activePage.id, activePage.shapes, pushToast, removeShape, selectedShapeId]);

  useEffect(() => {
    if (!inRoom || activeTool !== 'moveMedia' || !selectedShapeId) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Delete' && e.key !== 'Backspace') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      handleDeleteSelectedShape();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeTool, handleDeleteSelectedShape, inRoom, selectedShapeId]);

  const handleUndo = () => {
    const undone = undoLastAction(activePage.id);
    if (!undone) {
      pushToast('Nothing left to undo on this page', 'neutral');
    }
  };

  const handleSaveSession = () => {
    try {
      const payload = {
        app: 'StudyBoard',
        version: 1,
        exportedAt: new Date().toISOString(),
        boards: boardState.boards,
        activeBoardId: boardState.activeBoardId,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `studyboard-session-${roomCode || 'board'}.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      pushToast('Session saved as JSON', 'success');
    } catch {
      pushToast('Failed to export session file.', 'error');
    }
  };

  const handleLoadSessionFile = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Partial<BoardState> & {
        boards?: BoardPage[];
      };
      if (
        !parsed ||
        !Array.isArray(parsed.boards) ||
        parsed.boards.length === 0
      ) {
        pushToast('Invalid StudyBoard session file.', 'error');
        return;
      }

      const sanitizedBoards: BoardPage[] = parsed.boards.map((p, idx) => ({
        id: typeof p.id === 'string' && p.id ? p.id : uid('page'),
        name:
          typeof p.name === 'string' && p.name.trim()
            ? p.name
            : `Page ${idx + 1}`,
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
        backgroundStyle:
          p.backgroundStyle === 'ruled' ||
          p.backgroundStyle === 'grid' ||
          p.backgroundStyle === 'dotted' ||
          p.backgroundStyle === 'cornell' ||
          p.backgroundStyle === 'blackboard'
            ? p.backgroundStyle
            : 'blank',
      }));

      const nextActiveId =
        typeof parsed.activeBoardId === 'string' &&
        sanitizedBoards.some((b) => b.id === parsed.activeBoardId)
          ? parsed.activeBoardId
          : sanitizedBoards[0].id;

      pdfDocsRef.current.clear();
      restoreSession({
        boards: sanitizedBoards,
        activeBoardId: nextActiveId,
      });
      pushToast(
        `Loaded session (${sanitizedBoards.length} ${sanitizedBoards.length === 1 ? 'page' : 'pages'})`,
        'success'
      );
    } catch {
      pushToast('Could not read session JSON file.', 'error');
    }
  };

  const handleExportPagePdf = async () => {
    if (isExportingPdf) return;
    try {
      setIsExportingPdf(true);
      const pageSlug = activePage.name.toLowerCase().replace(/\s+/g, '-');
      const result = await exportBoardsToPdf(
        [activePage],
        `StudyBoard-${roomCode || 'board'}-${pageSlug}.pdf`
      );
      if (result === 'saved') {
        pushToast(`Exported ${activePage.name} as PDF`, 'success');
      } else if (result === 'shared') {
        pushToast('PDF ready to save or share', 'success');
      }
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Failed to export page as PDF.',
        'error'
      );
    } finally {
      setIsExportingPdf(false);
    }
  };

  const handleExportAllPdf = async () => {
    if (isExportingPdf) return;
    try {
      setIsExportingPdf(true);
      const result = await exportBoardsToPdf(
        boardState.boards,
        `StudyBoard-${roomCode || 'board'}.pdf`
      );
      if (result === 'saved') {
        pushToast(
          `Exported ${boardState.boards.length} ${boardState.boards.length === 1 ? 'page' : 'pages'} as PDF`,
          'success'
        );
      } else if (result === 'shared') {
        pushToast('PDF ready to save or share', 'success');
      }
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Failed to export PDF.',
        'error'
      );
    } finally {
      setIsExportingPdf(false);
    }
  };

  const myUserColor =
    users.find((u) => u.id === myUserId)?.color || USER_BADGE_COLORS[0];

  const canControlPdfPages = Boolean(
    activeMedia?.type === 'pdf-page' &&
      (activeMedia.uploaderId === myUserId || isHost)
  );

  if (!inRoom) {
    return (
      <LobbyScreen
        initialName={savedName}
        initialRoomCode={initialRoomCode}
        status={status}
        errorMessage={errorMessage}
        savedRooms={savedRooms}
        toasts={toasts}
        onDismissToast={dismissToast}
        onNameChange={persistDisplayName}
        onCreateRoom={handleCreateRoom}
        onJoinRoom={handleJoinRoom}
        onOpenSavedRoom={handleOpenSavedRoom}
        onRenameSavedRoom={handleRenameSavedRoom}
        onDeleteSavedRoom={handleDeleteSavedRoom}
      />
    );
  }

  return (
    <div className="flex h-dvh w-screen flex-col overflow-hidden bg-slate-50 select-none">
      {/* Zone 1: Fixed Top Header Bar + Multi-Page & Grid Strip (hidden in Focus Mode) */}
      {!isFocusMode && (
        <>
          <TopBar
            roomCode={roomCode}
            status={status}
            userCount={users.length}
            unreadChatCount={unreadChatCount}
            isMicMuted={isMicMuted}
            isRequestingMic={isRequestingMic}
            isCamOn={isCamOn}
            isRequestingCam={isRequestingCam}
            isExportingPdf={isExportingPdf}
            copied={copiedCode}
            isRoomSaved={isRoomSaved}
            savedRoomName={savedRoomName}
            onToggleSaveRoom={handleToggleSaveRoom}
            onCopyCode={handleCopyCode}
            onShareRoom={handleShareRoom}
            onToggleCamera={toggleCamera}
            onToggleMic={toggleMic}
            onToggleChat={() => {
              setUsersDrawerOpen(false);
              setSideNotepadOpen(false);
              setChatDrawerOpen((prev) => !prev);
            }}
            onToggleUsers={() => {
              setChatDrawerOpen(false);
              setSideNotepadOpen(false);
              setUsersDrawerOpen((prev) => !prev);
            }}
            onExportPng={() => {
              canvasRef.current?.exportPng(
                `studyboard-${roomCode}-${activePage.name.toLowerCase().replace(/\s+/g, '-')}.png`
              );
              pushToast('Saved page as PNG', 'success');
            }}
            onExportPagePdf={handleExportPagePdf}
            onExportAllPdf={handleExportAllPdf}
            onSaveSession={handleSaveSession}
            onLoadSessionFile={handleLoadSessionFile}
            onRequestClear={() => setClearModalOpen(true)}
            onLeave={handleLeaveRoom}
          />

          <PageStrip
            boards={boardState.boards}
            activeBoardId={activePage.id}
            activeBackground={activePage.backgroundStyle}
            sideNotepadOpen={sideNotepadOpen}
            hasActiveSideNote={Boolean(activePage.sideNote?.content.trim())}
            onSelectPage={selectBoardPage}
            onAddPage={() => addBoardPage(true)}
            onDeletePage={deleteBoardPage}
            onRenamePage={renameBoardPage}
            onToggleStar={toggleBoardStar}
            onChangeBackground={(style) => {
              setBoardBackground(activePage.id, style);
              if (style === 'blackboard' && inkColor === '#0F172A') {
                setInkColor('#F8FAFC');
              } else if (style !== 'blackboard' && inkColor === '#F8FAFC') {
                setInkColor('#0F172A');
              }
            }}
            onToggleSideNotepad={() => {
              setUsersDrawerOpen(false);
              setChatDrawerOpen(false);
              setSideNotepadOpen((prev) => !prev);
            }}
            onEnterFocusMode={() => {
              setUsersDrawerOpen(false);
              setChatDrawerOpen(false);
              setSideNotepadOpen(false);
              setIsFocusMode(true);
            }}
          />
        </>
      )}

      {/* Zone 2: Main Whiteboard Workspace */}
      <main className="relative min-h-0 flex-1 overflow-hidden">
        <WhiteboardCanvas
          ref={canvasRef}
          activePage={activePage}
          activeTool={activeTool}
          inkColor={inkColor}
          penSize={penSize}
          highlighterSize={highlighterSize}
          shapeSize={shapeSize}
          eraserSize={eraserSize}
          myUserId={myUserId}
          selectedMediaId={selectedMediaId}
          selectedShapeId={selectedShapeId}
          onSelectMedia={setSelectedMediaId}
          onSelectShapeItem={setSelectedShapeId}
          onCommitStroke={commitStroke}
          onRemoveStroke={removeStroke}
          onCommitShape={commitShape}
          onRemoveShape={(boardId, shapeId) =>
            removeShape(boardId, shapeId, true)
          }
          onCommitText={commitText}
          onRemoveText={removeText}
          onUpsertSticky={upsertStickyNote}
          onRemoveSticky={(boardId, stickyId) =>
            removeStickyNote(boardId, stickyId, true)
          }
          onTransformMedia={transformMedia}
          onLaserPoint={emitLaserPoint}
          onScaleChange={setScale}
        />

        {isFocusMode && (
          <button
            type="button"
            onClick={() => setIsFocusMode(false)}
            aria-label="Exit Focus Mode"
            className="fixed right-[max(0.75rem,env(safe-area-inset-right))] top-[max(0.75rem,env(safe-area-inset-top))] z-40 flex h-10 items-center gap-1.5 rounded-full border border-slate-200 bg-white/95 px-3.5 text-xs font-semibold text-slate-800 shadow-lg backdrop-blur-sm transition-colors hover:bg-slate-50 active:scale-95"
          >
            <Minimize className="h-3.5 w-3.5 text-blue-600" />
            <span>Exit Focus</span>
          </button>
        )}

        {!isFocusMode && (activeSpeakers.length > 0 || toasts.length > 0) && (
          <div className="pointer-events-none absolute inset-x-3 top-2.5 z-20 flex flex-col items-center gap-1.5">
            <ActiveSpeakerOverlay speakers={activeSpeakers} />

            {toasts.map((toast) => (
              <div
                key={toast.id}
                className="pointer-events-auto flex items-center gap-2 rounded-xl border border-slate-200 bg-white/95 px-3 py-1.5 text-xs font-medium text-slate-800 shadow-md backdrop-blur-sm"
              >
                <span>{toast.message}</span>
                <button
                  type="button"
                  onClick={() => dismissToast(toast.id)}
                  aria-label="Dismiss notification"
                  className="text-slate-400 hover:text-slate-700"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}

        {!isFocusMode && (
          <VideoTilesOverlay
            localStream={localVideoStream}
            facingMode={facingMode}
            remoteStreams={remoteVideoStreams}
            myName={myName}
            myColor={myUserColor}
            onFlipCamera={flipCamera}
          />
        )}

        <RemoteAudioPlayers streams={remoteStreams} />
      </main>

      {/* Zone 3: Bottom Control Area (hidden in Focus Mode) */}
      {!isFocusMode && (
        <BottomToolbar
          activeTool={activeTool}
          lastShape={lastShape}
          inkColor={inkColor}
          penSize={penSize}
          highlighterSize={highlighterSize}
          shapeSize={shapeSize}
          eraserSize={eraserSize}
          mediaItems={activePage.mediaItems}
          hasShapes={activePage.shapes.length > 0}
          activeMedia={activeMedia}
          activeMediaIndex={activeMediaIndex}
          selectedShape={selectedShape}
          canControlPdfPages={canControlPdfPages}
          isRenderingPage={isRenderingPage}
          clearInkOnPageChange={clearInkOnPageChange}
          scale={scale}
          onSelectTool={setActiveTool}
          onSelectShape={(shape) => {
            setLastShape(shape);
            setActiveTool(shape);
          }}
          onSelectColor={setInkColor}
          onChangePenSize={setPenSize}
          onChangeHighlighterSize={setHighlighterSize}
          onChangeShapeSize={setShapeSize}
          onChangeEraserSize={setEraserSize}
          onUndo={handleUndo}
          onAddStickyNote={() => canvasRef.current?.createStickyNote()}
          onUploadFiles={handleUploadFiles}
          onZoomIn={() => canvasRef.current?.zoomIn()}
          onZoomOut={() => canvasRef.current?.zoomOut()}
          onResetView={() => canvasRef.current?.resetView()}
          onCycleMedia={handleCycleMedia}
          onToggleClearInk={setClearInkOnPageChange}
          onPrevPage={() => handleFlipPdfPage(-1)}
          onNextPage={() => handleFlipPdfPage(1)}
          onRemoveMedia={handleRemoveMedia}
          onDeleteSelectedShape={handleDeleteSelectedShape}
          onDeselectShape={() => setSelectedShapeId(null)}
        />
      )}

      {/* Slide-over Per-Page Side Notepad */}
      <SideNotepadDrawer
        isOpen={sideNotepadOpen && !isFocusMode}
        pageName={activePage.name}
        sideNote={activePage.sideNote || { content: '', updatedAt: 0 }}
        onChangeContent={(content) => setBoardSideNote(activePage.id, content)}
        onClose={() => setSideNotepadOpen(false)}
      />

      {/* Slide-over Participants Drawer */}
      <UsersDrawer
        isOpen={usersDrawerOpen}
        users={users}
        myUserId={myUserId}
        onClose={() => setUsersDrawerOpen(false)}
      />

      {/* Slide-over Room Chat Drawer */}
      <ChatDrawer
        isOpen={chatDrawerOpen}
        messages={chatMessages}
        myUserId={myUserId}
        onSendMessage={sendChatMessage}
        onClose={() => setChatDrawerOpen(false)}
      />

      {/* Clear Board Confirmation Modal */}
      {clearModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="clear-modal-title"
        >
          <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
            <h2
              id="clear-modal-title"
              className="font-[var(--font-display)] text-lg font-bold text-slate-900"
            >
              Clear {activePage.name}?
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              This removes drawings, shapes, and text notes on{' '}
              <span className="font-semibold text-slate-800">
                {activePage.name}
              </span>{' '}
              for everyone in{' '}
              <span className="font-mono font-semibold text-slate-800">
                {roomCode}
              </span>
              .
            </p>

            <div className="mt-6 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  clearBoard(activePage.id, false);
                  setClearModalOpen(false);
                  pushToast(`Cleared ${activePage.name}`, 'neutral');
                }}
                className="h-11 w-full rounded-xl bg-red-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-red-700"
              >
                Clear Drawings, Shapes &amp; Text
              </button>

              {activePage.mediaItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    for (const m of activePage.mediaItems) {
                      if (m.pdfDocId) pdfDocsRef.current.delete(m.pdfDocId);
                    }
                    setSelectedMediaId(null);
                    clearBoard(activePage.id, true);
                    setClearModalOpen(false);
                    pushToast(`Cleared everything on ${activePage.name}`, 'neutral');
                  }}
                  className="h-11 w-full rounded-xl border border-red-200 bg-red-50 px-4 text-sm font-semibold text-red-700 transition-colors hover:bg-red-100"
                >
                  Clear Everything (Incl. Media)
                </button>
              )}

              <button
                type="button"
                onClick={() => setClearModalOpen(false)}
                className="h-11 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Save Room Name Modal */}
      {saveModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="save-room-modal-title"
        >
          <form
            onSubmit={handleConfirmSaveRoom}
            className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <h2
              id="save-room-modal-title"
              className="font-[var(--font-display)] text-lg font-bold text-slate-900"
            >
              Save This Room
            </h2>
            <p className="mt-1.5 text-sm text-slate-600">
              Keep{' '}
              <span className="font-mono font-semibold text-slate-800">
                {roomCode}
              </span>{' '}
              on this device with auto-save so you can reopen or rehost it later.
            </p>

            <div className="mt-4">
              <label
                htmlFor="save-room-name-input"
                className="block text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Room Name
              </label>
              <input
                id="save-room-name-input"
                type="text"
                maxLength={60}
                autoFocus
                value={saveNameDraft}
                onChange={(e) => setSaveNameDraft(e.target.value)}
                placeholder="e.g., Electrical Machines Notes"
                disabled={isSavingRoomOp}
                className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm font-medium text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none"
              />
            </div>

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                disabled={isSavingRoomOp}
                onClick={() => setSaveModalOpen(false)}
                className="h-11 flex-1 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSavingRoomOp}
                className="h-11 flex-1 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-60"
              >
                {isSavingRoomOp ? 'Saving...' : 'Save Room'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm Stop Saving Room Modal */}
      {unsaveModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="unsave-room-modal-title"
        >
          <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-6 shadow-2xl">
            <h2
              id="unsave-room-modal-title"
              className="font-[var(--font-display)] text-lg font-bold text-slate-900"
            >
              Stop Saving Room?
            </h2>
            <p className="mt-2 text-sm text-slate-600">
              This will delete{' '}
              <span className="font-semibold text-slate-800">
                {savedRoomName || roomCode}
              </span>{' '}
              from your device&apos;s Saved Rooms. Your current live session will
              stay open until you leave.
            </p>

            <div className="mt-5 flex gap-2">
              <button
                type="button"
                disabled={isSavingRoomOp}
                onClick={() => setUnsaveModalOpen(false)}
                className="h-11 flex-1 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              >
                Keep Saved
              </button>
              <button
                type="button"
                disabled={isSavingRoomOp}
                onClick={() => void handleConfirmUnsaveRoom()}
                className="h-11 flex-1 rounded-xl bg-red-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-red-700 disabled:opacity-60"
              >
                {isSavingRoomOp ? 'Removing...' : 'Remove'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
