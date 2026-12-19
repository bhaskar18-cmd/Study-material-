import { useCallback, useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { MediaConnection } from 'peerjs';
import {
  ActiveSpeakerOverlay,
  RemoteAudioPlayers,
} from './components/ActiveSpeakerOverlay';
import { BottomToolbar } from './components/BottomToolbar';
import { ChatDrawer } from './components/ChatDrawer';
import { LobbyScreen } from './components/LobbyScreen';
import { PageStrip } from './components/PageStrip';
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

const NAME_STORAGE_KEY = 'studyboard_display_name';

export default function App() {
  const [savedName] = useState(() => {
    try {
      return localStorage.getItem(NAME_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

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

  const canvasRef = useRef<WhiteboardCanvasHandle | null>(null);
  const pdfDocsRef = useRef<Map<string, PDFDocumentProxy>>(new Map());
  const boardStateRef = useRef<BoardState | null>(null);
  const chatOpenRef = useRef(false);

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
    joinRoom,
    leaveRoom,
    syncMicState,
    syncCamState,
    commitStroke,
    commitShape,
    removeShape,
    commitText,
    removeText,
    undoLastAction,
    addMediaItems,
    upsertMedia,
    transformMedia,
    removeMediaItem,
    requestPdfPage,
    addBoardPage,
    selectBoardPage,
    deleteBoardPage,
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
    try {
      localStorage.setItem(NAME_STORAGE_KEY, name);
    } catch {
      // ignore storage errors
    }
    createRoom(name);
  };

  const handleJoinRoom = (name: string, code: string) => {
    try {
      localStorage.setItem(NAME_STORAGE_KEY, name);
    } catch {
      // ignore storage errors
    }
    joinRoom(name, code);
  };

  const handleLeaveRoom = () => {
    pdfDocsRef.current.clear();
    setSelectedMediaId(null);
    setSelectedShapeId(null);
    setUsersDrawerOpen(false);
    setChatDrawerOpen(false);
    setUnreadChatCount(0);
    setClearModalOpen(false);
    leaveRoom();
  };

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
        strokes: Array.isArray(p.strokes) ? p.strokes : [],
        shapes: Array.isArray(p.shapes) ? p.shapes : [],
        textItems: Array.isArray(p.textItems) ? p.textItems : [],
        mediaItems: Array.isArray(p.mediaItems) ? p.mediaItems : [],
        backgroundStyle:
          p.backgroundStyle === 'ruled' ||
          p.backgroundStyle === 'grid' ||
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
        onCreateRoom={handleCreateRoom}
        onJoinRoom={handleJoinRoom}
      />
    );
  }

  return (
    <div className="flex h-dvh w-screen flex-col overflow-hidden bg-slate-50 select-none">
      {/* Zone 1: Fixed Top Header Bar + Multi-Page & Grid Strip */}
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
        onCopyCode={handleCopyCode}
        onShareRoom={handleShareRoom}
        onToggleCamera={toggleCamera}
        onToggleMic={toggleMic}
        onToggleChat={() => {
          setUsersDrawerOpen(false);
          setChatDrawerOpen((prev) => !prev);
        }}
        onToggleUsers={() => {
          setChatDrawerOpen(false);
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
        onSelectPage={selectBoardPage}
        onAddPage={() => addBoardPage(true)}
        onDeletePage={deleteBoardPage}
        onChangeBackground={(style) => {
          setBoardBackground(activePage.id, style);
          if (style === 'blackboard' && inkColor === '#0F172A') {
            setInkColor('#F8FAFC');
          } else if (style !== 'blackboard' && inkColor === '#F8FAFC') {
            setInkColor('#0F172A');
          }
        }}
      />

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
          onCommitShape={commitShape}
          onRemoveShape={(boardId, shapeId) =>
            removeShape(boardId, shapeId, true)
          }
          onCommitText={commitText}
          onRemoveText={removeText}
          onTransformMedia={transformMedia}
          onLaserPoint={emitLaserPoint}
          onScaleChange={setScale}
        />

        {(activeSpeakers.length > 0 || toasts.length > 0) && (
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

        <VideoTilesOverlay
          localStream={localVideoStream}
          facingMode={facingMode}
          remoteStreams={remoteVideoStreams}
          myName={myName}
          myColor={myUserColor}
          onFlipCamera={flipCamera}
        />

        <RemoteAudioPlayers streams={remoteStreams} />
      </main>

      {/* Zone 3: Bottom Control Area */}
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
    </div>
  );
}
