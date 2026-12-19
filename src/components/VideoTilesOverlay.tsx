import { useEffect, useRef, useState } from 'react';
import { ChevronDown, EyeOff, RefreshCw, Video } from 'lucide-react';
import type {
  CameraFacingMode,
  RemoteVideoStream,
} from '../hooks/useVideoChat';

interface VideoTileStreamProps {
  stream: MediaStream;
  mirrored?: boolean;
}

function StreamVideo({ stream, mirrored = false }: VideoTileStreamProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    el.play().catch(() => {});
  }, [stream]);

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted
      className={`h-full w-full object-cover ${mirrored ? '-scale-x-100' : ''}`}
    />
  );
}

interface VideoTilesOverlayProps {
  localStream: MediaStream | null;
  facingMode: CameraFacingMode;
  remoteStreams: RemoteVideoStream[];
  myName: string;
  myColor: string;
  onFlipCamera: () => void;
}

export function VideoTilesOverlay({
  localStream,
  facingMode,
  remoteStreams,
  myName,
  myColor,
  onFlipCamera,
}: VideoTilesOverlayProps) {
  const [minimized, setMinimized] = useState(false);

  const totalFeeds = (localStream ? 1 : 0) + remoteStreams.length;

  useEffect(() => {
    if (totalFeeds === 0 && minimized) {
      setMinimized(false);
    }
  }, [minimized, totalFeeds]);

  if (totalFeeds === 0) return null;

  if (minimized) {
    return (
      <div className="pointer-events-none absolute bottom-2.5 right-2.5 z-20">
        <button
          type="button"
          onClick={() => setMinimized(false)}
          aria-label={`Show ${totalFeeds} active camera ${totalFeeds === 1 ? 'feed' : 'feeds'}`}
          className="pointer-events-auto flex h-10 min-h-[40px] items-center gap-1.5 rounded-full border border-slate-200 bg-white/95 px-3 text-xs font-semibold text-slate-800 shadow-lg backdrop-blur-sm transition-colors hover:bg-slate-50 active:scale-95"
        >
          <Video className="h-4 w-4 text-blue-600" />
          <span className="tabular-nums">
            {totalFeeds} {totalFeeds === 1 ? 'Cam' : 'Cams'}
          </span>
        </button>
      </div>
    );
  }

  return (
    <div className="pointer-events-none absolute bottom-2.5 right-2.5 z-20 flex max-h-[calc(100%-1.5rem)] flex-col items-end gap-1.5">
      {/* Compact Hide/Minimize Bar */}
      <button
        type="button"
        onClick={() => setMinimized(true)}
        aria-label="Hide video tiles"
        title="Minimize camera tiles"
        className="pointer-events-auto flex h-7 items-center gap-1 rounded-full border border-slate-200 bg-white/95 px-2.5 text-[11px] font-semibold text-slate-700 shadow-sm backdrop-blur-sm transition-colors hover:bg-slate-50 active:scale-95"
      >
        <EyeOff className="h-3 w-3 text-slate-500" />
        <span>Hide Video</span>
        <ChevronDown className="h-3 w-3 text-slate-400" />
      </button>

      {/* Stacked Picture-in-Picture Tiles */}
      <div className="flex flex-col items-end gap-1.5 overflow-y-auto no-scrollbar">
        {localStream && (
          <div className="pointer-events-auto relative h-20 w-28 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-900 shadow-lg sm:h-28 sm:w-36">
            <StreamVideo
              stream={localStream}
              mirrored={facingMode === 'user'}
            />

            {/* Flip Camera Button (Front / Rear Doc Cam) */}
            <button
              type="button"
              onClick={onFlipCamera}
              aria-label="Flip front and rear camera"
              title={
                facingMode === 'user'
                  ? 'Switch to rear camera'
                  : 'Switch to front camera'
              }
              className="absolute right-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900/70 text-white backdrop-blur-xs transition-colors hover:bg-slate-900 active:scale-95"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>

            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center gap-1.5 bg-gradient-to-t from-slate-950/85 via-slate-950/45 to-transparent px-2 pb-1 pt-3">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: myColor }}
                aria-hidden="true"
              />
              <span className="truncate text-[11px] font-medium text-white">
                {myName ? `${myName} (You)` : 'You'}
              </span>
            </div>
          </div>
        )}

        {remoteStreams.map((remote) => (
          <div
            key={remote.peerId}
            className="pointer-events-auto relative h-20 w-28 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-900 shadow-lg sm:h-28 sm:w-36"
          >
            <StreamVideo stream={remote.stream} />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center gap-1.5 bg-gradient-to-t from-slate-950/85 via-slate-950/45 to-transparent px-2 pb-1 pt-3">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: remote.color }}
                aria-hidden="true"
              />
              <span className="truncate text-[11px] font-medium text-white">
                {remote.name}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
