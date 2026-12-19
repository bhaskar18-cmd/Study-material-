import React, { useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileDown,
  FileText,
  Files,
  FolderOpen,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  MoreVertical,
  Share2,
  Trash2,
  Users,
  Video,
  VideoOff,
} from 'lucide-react';
import type { ConnectionStatus } from '../types/whiteboard';

interface TopBarProps {
  roomCode: string;
  status: ConnectionStatus;
  userCount: number;
  unreadChatCount: number;
  isMicMuted: boolean;
  isRequestingMic: boolean;
  isCamOn: boolean;
  isRequestingCam: boolean;
  isExportingPdf: boolean;
  copied: boolean;
  onCopyCode: () => void;
  onShareRoom: () => void;
  onToggleCamera: () => void;
  onToggleMic: () => void;
  onToggleChat: () => void;
  onToggleUsers: () => void;
  onExportPng: () => void;
  onExportPagePdf: () => void;
  onExportAllPdf: () => void;
  onSaveSession: () => void;
  onLoadSessionFile: (file: File) => void;
  onRequestClear: () => void;
  onLeave: () => void;
}

export function TopBar({
  roomCode,
  status,
  userCount,
  unreadChatCount,
  isMicMuted,
  isRequestingMic,
  isCamOn,
  isRequestingCam,
  isExportingPdf,
  copied,
  onCopyCode,
  onShareRoom,
  onToggleCamera,
  onToggleMic,
  onToggleChat,
  onToggleUsers,
  onExportPng,
  onExportPagePdf,
  onExportAllPdf,
  onSaveSession,
  onLoadSessionFile,
  onRequestClear,
  onLeave,
}: TopBarProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const sessionInputRef = useRef<HTMLInputElement | null>(null);

  const handleSessionFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onLoadSessionFile(file);
    }
    e.target.value = '';
  };

  const statusConfig = (() => {
    switch (status) {
      case 'connected':
        return {
          label: 'Connected',
          dotClass: 'bg-emerald-500',
          pulse: false,
        };
      case 'connecting':
        return {
          label: 'Connecting',
          dotClass: 'bg-amber-500',
          pulse: true,
        };
      case 'reconnecting':
        return {
          label: 'Reconnecting',
          dotClass: 'bg-amber-500',
          pulse: true,
        };
      case 'error':
        return {
          label: 'Connection error',
          dotClass: 'bg-red-500',
          pulse: false,
        };
      default:
        return {
          label: 'Disconnected',
          dotClass: 'bg-slate-400',
          pulse: false,
        };
    }
  })();

  return (
    <header className="relative z-30 shrink-0 border-b border-slate-200 bg-white pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      <input
        ref={sessionInputRef}
        type="file"
        accept=".json,application/json"
        onChange={handleSessionFileChange}
        className="hidden"
      />

      <div className="flex h-12 items-center justify-between gap-1.5 px-2 sm:gap-2 sm:px-4">
        {/* Left: Connection dot + Room code copy button */}
        <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
          <div
            className="flex shrink-0 items-center gap-1.5"
            title={statusConfig.label}
            aria-label={`Status: ${statusConfig.label}`}
          >
            <span className="relative flex h-2.5 w-2.5 shrink-0">
              {statusConfig.pulse && (
                <span
                  className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-75 ${statusConfig.dotClass}`}
                />
              )}
              <span
                className={`relative inline-flex h-2.5 w-2.5 rounded-full ${statusConfig.dotClass}`}
              />
            </span>
            <span className="hidden text-xs font-medium text-slate-600 sm:inline">
              {statusConfig.label}
            </span>
          </div>

          <button
            type="button"
            onClick={onCopyCode}
            title="Copy room code"
            aria-label={`Copy room code ${roomCode}`}
            className="flex h-10 min-h-[40px] items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2 font-mono text-xs font-semibold tracking-wide text-slate-900 transition-colors hover:bg-slate-100 active:scale-[0.98] whitespace-nowrap shrink-0 sm:gap-1.5 sm:px-3 sm:text-sm"
          >
            <span>{roomCode}</span>
            {copied ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-slate-500" />
            )}
          </button>
        </div>

        {/* Right: Camera + Mic + Chat + Users Count + More Menu */}
        <div className="relative flex shrink-0 items-center gap-1 sm:gap-1.5">
          <button
            type="button"
            disabled={isRequestingCam}
            onClick={onToggleCamera}
            aria-label={isCamOn ? 'Turn off camera' : 'Turn on camera'}
            aria-pressed={isCamOn}
            title={isCamOn ? 'Turn off camera' : 'Turn on camera'}
            className={`relative flex h-10 w-9 min-h-[40px] min-w-[36px] items-center justify-center rounded-xl border transition-colors active:scale-[0.98] disabled:opacity-60 shrink-0 sm:w-10 ${
              isCamOn
                ? 'border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100'
                : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {isCamOn ? (
              <>
                <Video className="h-4 w-4" />
                <span
                  className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-blue-600"
                  aria-hidden="true"
                />
              </>
            ) : (
              <VideoOff className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            disabled={isRequestingMic}
            onClick={onToggleMic}
            aria-label={isMicMuted ? 'Unmute microphone' : 'Mute microphone'}
            aria-pressed={!isMicMuted}
            title={isMicMuted ? 'Unmute mic (Voice Chat)' : 'Mute mic'}
            className={`relative flex h-10 w-9 min-h-[40px] min-w-[36px] items-center justify-center rounded-xl border transition-colors active:scale-[0.98] disabled:opacity-60 shrink-0 sm:w-10 ${
              isMicMuted
                ? 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                : 'border-emerald-300 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
            }`}
          >
            {isMicMuted ? (
              <MicOff className="h-4 w-4" />
            ) : (
              <>
                <Mic className="h-4 w-4" />
                <span
                  className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-emerald-500"
                  aria-hidden="true"
                />
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleChat}
            aria-label={
              unreadChatCount > 0
                ? `Open room chat (${unreadChatCount} unread)`
                : 'Open room chat'
            }
            title="Room Chat"
            className="relative flex h-10 w-9 min-h-[40px] min-w-[36px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-50 active:scale-[0.98] shrink-0 sm:w-10"
          >
            <MessageSquare className="h-4 w-4" />
            {unreadChatCount > 0 && (
              <span
                className="absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-red-500"
                aria-hidden="true"
              />
            )}
          </button>

          <button
            type="button"
            onClick={onToggleUsers}
            aria-label={`${userCount} participants in room. Open list`}
            title="Participants"
            className="flex h-10 min-h-[40px] min-w-[40px] items-center justify-center gap-1 rounded-xl border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 active:scale-[0.98] whitespace-nowrap shrink-0 sm:gap-1.5 sm:px-2.5"
          >
            <Users className="h-4 w-4 text-blue-600" />
            <span className="tabular-nums">{userCount}</span>
          </button>

          <button
            type="button"
            onClick={() => setMoreOpen((prev) => !prev)}
            aria-label="More room actions"
            aria-expanded={moreOpen}
            title="More options"
            className={`flex h-10 w-9 min-h-[40px] min-w-[36px] items-center justify-center rounded-xl border transition-colors active:scale-[0.98] shrink-0 sm:w-10 ${
              moreOpen
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <MoreVertical className="h-4 w-4" />
          </button>

          {moreOpen && (
            <>
              <div
                className="fixed inset-0 z-40"
                onClick={() => setMoreOpen(false)}
                aria-hidden="true"
              />
              <div
                role="menu"
                className="absolute right-0 top-12 z-50 w-60 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreOpen(false);
                    onShareRoom();
                  }}
                  className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <Share2 className="h-4 w-4 text-slate-500" />
                  <span>Share Invite Link</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreOpen(false);
                    onExportPng();
                  }}
                  className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <Download className="h-4 w-4 text-slate-500" />
                  <span>Save as PNG</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  disabled={isExportingPdf}
                  onClick={() => {
                    setMoreOpen(false);
                    onExportPagePdf();
                  }}
                  className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
                >
                  <FileText className="h-4 w-4 text-slate-500" />
                  <span>Export Page as PDF</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  disabled={isExportingPdf}
                  onClick={() => {
                    setMoreOpen(false);
                    onExportAllPdf();
                  }}
                  className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-50"
                >
                  <Files className="h-4 w-4 text-slate-500" />
                  <span>Export All Pages as PDF</span>
                </button>

                <div className="my-1 h-px bg-slate-100" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreOpen(false);
                    onSaveSession();
                  }}
                  className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <FileDown className="h-4 w-4 text-slate-500" />
                  <span>Save Session (.json)</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreOpen(false);
                    sessionInputRef.current?.click();
                  }}
                  className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
                >
                  <FolderOpen className="h-4 w-4 text-slate-500" />
                  <span>Open Session (.json)</span>
                </button>

                <div className="my-1 h-px bg-slate-100" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreOpen(false);
                    onRequestClear();
                  }}
                  className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium text-red-600 transition-colors hover:bg-red-50"
                >
                  <Trash2 className="h-4 w-4" />
                  <span>Clear Board</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMoreOpen(false);
                    onLeave();
                  }}
                  className="flex min-h-[42px] w-full items-center gap-2.5 rounded-xl px-3 text-left text-sm font-medium text-slate-700 transition-colors hover:bg-slate-100"
                >
                  <LogOut className="h-4 w-4 text-slate-500" />
                  <span>Leave Room</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
