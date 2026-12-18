import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  Loader2,
  PenTool,
  Plus,
} from 'lucide-react';
import type { ConnectionStatus } from '../types/whiteboard';

interface LobbyScreenProps {
  initialName: string;
  initialRoomCode: string;
  status: ConnectionStatus;
  errorMessage: string | null;
  onCreateRoom: (displayName: string) => void;
  onJoinRoom: (displayName: string, roomCode: string) => void;
}

export function LobbyScreen({
  initialName,
  initialRoomCode,
  status,
  errorMessage,
  onCreateRoom,
  onJoinRoom,
}: LobbyScreenProps) {
  const [displayName, setDisplayName] = useState(initialName);
  const [roomInput, setRoomInput] = useState(initialRoomCode);
  const [validationError, setValidationError] = useState<string | null>(null);

  const isConnecting = status === 'connecting' || status === 'reconnecting';

  const handleCreate = () => {
    const trimmed = displayName.trim();
    if (!trimmed) {
      setValidationError('Please enter your display name first.');
      return;
    }
    setValidationError(null);
    onCreateRoom(trimmed);
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = displayName.trim();
    if (!trimmed) {
      setValidationError('Please enter your display name first.');
      return;
    }
    if (!roomInput.trim()) {
      setValidationError('Please enter a room code to join.');
      return;
    }
    setValidationError(null);
    onJoinRoom(trimmed, roomInput);
  };

  const shownError = validationError || errorMessage;

  return (
    <div className="h-dvh w-screen overflow-y-auto bg-slate-50 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      <div className="flex min-h-full w-full items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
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
              id="display-name"
              type="text"
              maxLength={28}
              value={displayName}
              onChange={(e) => {
                setDisplayName(e.target.value);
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
      </div>
    </div>
  );
}
