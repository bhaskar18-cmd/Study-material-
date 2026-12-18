import { useEffect, useRef } from 'react';
import type { ActiveSpeaker, RemoteAudioStream } from '../hooks/useVoiceChat';

function RemoteAudioPlayer({ stream }: { stream: MediaStream }) {
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    el.play().catch(() => {});
  }, [stream]);

  return <audio ref={audioRef} autoPlay playsInline className="hidden" />;
}

export function RemoteAudioPlayers({
  streams,
}: {
  streams: RemoteAudioStream[];
}) {
  if (streams.length === 0) return null;
  return (
    <div className="hidden" aria-hidden="true">
      {streams.map((item) => (
        <RemoteAudioPlayer key={item.peerId} stream={item.stream} />
      ))}
    </div>
  );
}

export function ActiveSpeakerOverlay({
  speakers,
}: {
  speakers: ActiveSpeaker[];
}) {
  if (speakers.length === 0) return null;

  return (
    <div
      className="pointer-events-none flex flex-col items-center gap-1.5"
      aria-live="polite"
      aria-label="Active speakers"
    >
      {speakers.map((speaker) => {
        const initial = (speaker.name.trim().charAt(0) || '?').toUpperCase();
        return (
          <div
            key={speaker.userId}
            className={`pointer-events-none flex items-center gap-2 rounded-full border border-slate-200/90 bg-white/95 py-1 pl-1.5 pr-3 shadow-md backdrop-blur-sm transition-all duration-300 ${
              speaker.leaving
                ? 'opacity-0 -translate-y-1'
                : 'opacity-100 translate-y-0'
            }`}
          >
            <span
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
              style={{ backgroundColor: speaker.color }}
              aria-hidden="true"
            >
              {initial}
            </span>
            <span className="max-w-[160px] truncate text-xs font-semibold text-slate-900">
              {speaker.name}
            </span>
            <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
          </div>
        );
      })}
    </div>
  );
}
