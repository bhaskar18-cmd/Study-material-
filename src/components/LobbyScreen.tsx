import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  Check,
  Loader2,
  Pencil,
  PenTool,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { ConnectionStatus, ToastItem } from '../types/whiteboard';
import type { SavedRoomRecord } from '../utils/savedRoomsDb';

interface LobbyScreenProps {
  initialName: string;
  initialRoomCode: string;
  status: ConnectionStatus;
  errorMessage: string | null;
  savedRooms: SavedRoomRecord[];
  toasts: ToastItem[];
  onDismissToast: (id: string) => void;
  onNameChange?: (name: string) => void;
  onCreateRoom: (displayName: string) => void;
  onJoinRoom: (displayName: string, roomCode: string) => void;
  onOpenSavedRoom: (displayName: string, room: SavedRoomRecord) => void;
  onRenameSavedRoom: (roomCode: string, newName: string) => Promise<void>;
  onDeleteSavedRoom: (roomCode: string) => Promise<void>;
}

const NAME_STORAGE_KEY = 'studyboard_display_name';

function formatSavedTime(ts: number): string {
  if (!ts) return 'Recently';
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return 'Saved';
  }
}

export function LobbyScreen({
  initialName,
  initialRoomCode,
  status,
  errorMessage,
  savedRooms,
  toasts,
  onDismissToast,
  onNameChange,
  onCreateRoom,
  onJoinRoom,
  onOpenSavedRoom,
  onRenameSavedRoom,
  onDeleteSavedRoom,
}: LobbyScreenProps) {
  const [displayName, setDisplayName] = useState(() => {
    try {
      return localStorage.getItem(NAME_STORAGE_KEY) || initialName || '';
    } catch {
      return initialName || '';
    }
  });
  const [roomInput, setRoomInput] = useState(initialRoomCode);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [editingCode, setEditingCode] = useState<string | null>(null);
  const [editNameDraft, setEditNameDraft] = useState('');
  const [confirmDeleteCode, setConfirmDeleteCode] = useState<string | null>(
    null
  );
  const [busyCode, setBusyCode] = useState<string | null>(null);

  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const isConnecting = status === 'connecting' || status === 'reconnecting';

  const requireDisplayName = (): string | null => {
    const trimmed = displayName.trim();
    if (!trimmed) {
      setValidationError('Please enter your display name first.');
      nameInputRef.current?.focus();
      nameInputRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
      return null;
    }
    try {
      localStorage.setItem(NAME_STORAGE_KEY, trimmed);
    } catch {
      // ignore storage errors
    }
    onNameChange?.(trimmed);
    return trimmed;
  };

  const handleCreate = () => {
    const trimmed = requireDisplayName();
    if (!trimmed) return;
    setValidationError(null);
    onCreateRoom(trimmed);
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = requireDisplayName();
    if (!trimmed) return;
    if (!roomInput.trim()) {
      setValidationError('Please enter a room code to join.');
      return;
    }
    setValidationError(null);
    onJoinRoom(trimmed, roomInput);
  };

  const handleOpenSaved = (room: SavedRoomRecord) => {
    const trimmed = requireDisplayName();
    if (!trimmed) return;
    setValidationError(null);
    onOpenSavedRoom(trimmed, room);
  };

  const startRename = (room: SavedRoomRecord) => {
    setConfirmDeleteCode(null);
    setEditingCode(room.roomCode);
    setEditNameDraft(room.roomName);
  };

  const submitRename = async (roomCode: string) => {
    const clean = editNameDraft.trim().slice(0, 60);
    if (!clean) {
      setEditingCode(null);
      return;
    }
    setBusyCode(roomCode);
    try {
      await onRenameSavedRoom(roomCode, clean);
      setEditingCode(null);
    } finally {
      setBusyCode(null);
    }
  };

  const confirmDelete = async (roomCode: string) => {
    setBusyCode(roomCode);
    try {
      await onDeleteSavedRoom(roomCode);
      setConfirmDeleteCode(null);
    } finally {
      setBusyCode(null);
    }
  };

  const shownError = validationError || errorMessage;

  return (
    <div className="h-dvh w-screen overflow-y-auto bg-slate-50 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      {toasts.length > 0 && (
        <div className="pointer-events-none fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-50 flex flex-col items-center gap-1.5">
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className="pointer-events-auto flex items-center gap-2 rounded-xl border border-slate-200 bg-white/95 px-3 py-1.5 text-xs font-medium text-slate-800 shadow-md backdrop-blur-sm"
            >
              <span>{toast.message}</span>
              <button
                type="button"
                onClick={() => onDismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="text-slate-400 hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="flex min-h-full w-full flex-col items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md space-y-4">
          <div className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
            {/* Compact Brand Header */}
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-xs">
                <PenTool className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <h1 className="font-[var(--font-display)] text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
                  StudyBoard
                </h1>
                <p className="text-xs text-slate-500">
                  Real-time collaborative study whiteboard
                </p>
              </div>
            </div>

            <div className="mt-5">
              <label
                htmlFor="display-name"
                className="block text-sm font-medium text-slate-700"
              >
                Your Display Name
              </label>
              <input
                ref={nameInputRef}
                id="display-name"
                type="text"
                maxLength={28}
                value={displayName}
                onChange={(e) => {
                  const next = e.target.value;
                  const trimmed = next.trim();
                  setDisplayName(next);
                  try {
                    localStorage.setItem(NAME_STORAGE_KEY, trimmed);
                  } catch {
                    // ignore storage errors
                  }
                  onNameChange?.(trimmed);
                  if (validationError) setValidationError(null);
                }}
                placeholder="e.g., Aarav, Priya, Alex"
                disabled={isConnecting}
                className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-base text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none disabled:opacity-60"
              />
            </div>

            {shownError && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 sm:text-sm"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{shownError}</span>
              </div>
            )}

            {isConnecting && (
              <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800 sm:text-sm">
                <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                <span>
                  {status === 'reconnecting'
                    ? 'Reconnecting to room...'
                    : 'Connecting to peer network...'}
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={handleCreate}
              disabled={isConnecting}
              className="mt-5 flex h-11 min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-blue-700 active:scale-[0.99] disabled:opacity-60 whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              <span>Create Study Room</span>
            </button>

            <div className="my-5 flex items-center gap-3">
              <div className="h-px flex-1 bg-slate-200" />
              <span className="text-xs font-medium text-slate-400">
                or join with code
              </span>
              <div className="h-px flex-1 bg-slate-200" />
            </div>

            <form onSubmit={handleJoin} className="space-y-2.5">
              <label
                htmlFor="room-code"
                className="block text-sm font-medium text-slate-700"
              >
                Room Code
              </label>
              <div className="flex flex-col gap-2.5 sm:flex-row">
                <input
                  id="room-code"
                  type="text"
                  value={roomInput}
                  onChange={(e) => {
                    setRoomInput(e.target.value.toUpperCase());
                    if (validationError) setValidationError(null);
                  }}
                  placeholder="STUDY-4821"
                  disabled={isConnecting}
                  autoCapitalize="characters"
                  autoCorrect="off"
                  spellCheck={false}
                  className="h-11 min-h-[44px] w-full flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 font-mono text-base font-medium tracking-wider text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:bg-white focus:outline-none disabled:opacity-60"
                />
                <button
                  type="submit"
                  disabled={isConnecting}
                  className="flex h-11 min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-50 active:scale-[0.99] disabled:opacity-60 whitespace-nowrap"
                >
                  <span>Join Room</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </form>
          </div>

          {savedRooms.length > 0 && (
            <section
              aria-label="Saved Rooms"
              className="rounded-3xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5"
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Bookmark className="h-4 w-4 fill-blue-600 text-blue-600" />
                  <h2 className="font-[var(--font-display)] text-sm font-bold text-slate-900">
                    Saved Rooms
                  </h2>
                </div>
                <span className="text-xs font-medium text-slate-400">
                  Stored on device
                </span>
              </div>

              <div className="space-y-2.5">
                {savedRooms.map((room) => {
                  const isEditing = editingCode === room.roomCode;
                  const isConfirmingDelete = confirmDeleteCode === room.roomCode;
                  const isBusy = busyCode === room.roomCode;
                  const pageCount = room.boards.length;

                  return (
                    <div
                      key={room.roomCode}
                      className="rounded-2xl border border-slate-200 bg-slate-50/70 p-3 transition-colors"
                    >
                      <div className="flex items-start justify-between gap-2">
                        {isEditing ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              void submitRename(room.roomCode);
                            }}
                            className="flex min-w-0 flex-1 items-center gap-1.5"
                          >
                            <input
                              type="text"
                              maxLength={60}
                              autoFocus
                              value={editNameDraft}
                              onChange={(e) => setEditNameDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') setEditingCode(null);
                              }}
                              aria-label="Saved room name"
                              className="h-9 min-w-0 flex-1 rounded-lg border border-blue-400 bg-white px-2.5 text-sm font-semibold text-slate-900 focus:outline-none"
                            />
                            <button
                              type="submit"
                              disabled={isBusy}
                              aria-label="Save room name"
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                            >
                              <Check className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingCode(null)}
                              aria-label="Cancel rename"
                              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-100"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </form>
                        ) : (
                          <>
                            <div className="min-w-0 flex-1">
                              <h3 className="truncate text-sm font-semibold text-slate-900">
                                {room.roomName}
                              </h3>
                              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                                <span className="inline-flex items-center rounded-md border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-slate-700">
                                  {room.roomCode}
                                </span>
                                <span>
                                  {pageCount}{' '}
                                  {pageCount === 1 ? 'page' : 'pages'}
                                </span>
                                <span aria-hidden="true">•</span>
                                <span>{formatSavedTime(room.lastSavedAt)}</span>
                              </div>
                            </div>

                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                disabled={isConnecting || isBusy}
                                onClick={() => startRename(room)}
                                aria-label={`Rename ${room.roomName}`}
                                title="Rename room"
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-white hover:text-slate-800 disabled:opacity-50"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={isConnecting || isBusy}
                                onClick={() => {
                                  setEditingCode(null);
                                  setConfirmDeleteCode(
                                    isConfirmingDelete ? null : room.roomCode
                                  );
                                }}
                                aria-label={`Delete ${room.roomName}`}
                                title="Delete saved room"
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>

                      {isConfirmingDelete ? (
                        <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-2.5 py-2">
                          <span className="text-xs font-medium text-red-700">
                            Delete this saved room?
                          </span>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => setConfirmDeleteCode(null)}
                              className="h-8 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void confirmDelete(room.roomCode)}
                              className="h-8 rounded-lg bg-red-600 px-2.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      ) : (
                        !isEditing && (
                          <button
                            type="button"
                            disabled={isConnecting || isBusy}
                            onClick={() => handleOpenSaved(room)}
                            className="mt-2.5 flex h-9 min-h-[36px] w-full items-center justify-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 text-xs font-semibold text-blue-700 transition-colors hover:bg-blue-100 active:scale-[0.99] disabled:opacity-60"
                          >
                            <Play className="h-3.5 w-3.5 fill-current" />
                            <span>Open / Rehost</span>
                          </button>
                        )
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
