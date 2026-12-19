import { Crown, Mic, MicOff, Users, Video, X } from 'lucide-react';
import type { PeerUser } from '../types/whiteboard';

interface UsersDrawerProps {
  isOpen: boolean;
  users: PeerUser[];
  myUserId: string;
  onClose: () => void;
}

export function UsersDrawer({
  isOpen,
  users,
  myUserId,
  onClose,
}: UsersDrawerProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label="Connected participants"
    >
      <div
        className="fixed inset-0 bg-slate-900/30 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-l border-slate-200 bg-white shadow-2xl pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pr-[env(safe-area-inset-right)]">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
              <Users className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Participants
              </h2>
              <p className="text-xs text-slate-500 tabular-nums">
                {users.length} {users.length === 1 ? 'person' : 'people'} online
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close participants panel"
            className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <ul className="flex-1 space-y-1.5 overflow-y-auto p-3">
          {users.map((user) => {
            const isMe = user.id === myUserId;
            return (
              <li
                key={user.id}
                className="flex min-h-[44px] items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-sm"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: user.color }}
                    aria-hidden="true"
                  />
                  <span className="truncate font-medium text-slate-900">
                    {user.name}
                  </span>
                  {isMe && (
                    <span className="shrink-0 text-xs text-slate-500">
                      (You)
                    </span>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {user.isCamOn && (
                    <span
                      className="flex h-6 w-6 items-center justify-center rounded-lg bg-blue-50 text-blue-600"
                      title="Camera on"
                      aria-label="Camera on"
                    >
                      <Video className="h-3.5 w-3.5" />
                    </span>
                  )}

                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-lg ${
                      user.isMicMuted === false
                        ? 'bg-emerald-50 text-emerald-600'
                        : 'text-slate-400'
                    }`}
                    title={user.isMicMuted === false ? 'Mic live' : 'Muted'}
                    aria-label={user.isMicMuted === false ? 'Mic live' : 'Muted'}
                  >
                    {user.isMicMuted === false ? (
                      <Mic className="h-3.5 w-3.5" />
                    ) : (
                      <MicOff className="h-3.5 w-3.5" />
                    )}
                  </span>

                  {user.isHost && (
                    <span className="flex shrink-0 items-center gap-1 rounded-lg bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">
                      <Crown className="h-3.5 w-3.5" />
                      <span>Host</span>
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </aside>
    </div>
  );
}
