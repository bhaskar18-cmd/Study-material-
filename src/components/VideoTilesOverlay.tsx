import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  EyeOff,
  Maximize2,
  Minimize2,
  RefreshCw,
  Video,
} from 'lucide-react';
import type {
  CameraFacingMode,
  RemoteVideoStream,
} from '../hooks/useVideoChat';

type TileSize = 'mini' | 'medium' | 'full';

interface VideoTileStreamProps {
  stream: MediaStream;
  mirrored?: boolean;
  fitContain?: boolean;
}

function StreamVideo({
  stream,
  mirrored = false,
  fitContain = false,
}: VideoTileStreamProps) {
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
      className={`h-full w-full ${fitContain ? 'object-contain' : 'object-cover'} ${
        mirrored ? '-scale-x-100' : ''
      }`}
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

interface NormalizedTile {
  key: string;
  isLocal: boolean;
  stream: MediaStream;
  name: string;
  color: string;
  mirrored: boolean;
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
  const [tileSizes, setTileSizes] = useState<Record<string, TileSize>>({});

  const tiles: NormalizedTile[] = [];
  if (localStream) {
    tiles.push({
      key: 'local',
      isLocal: true,
      stream: localStream,
      name: myName ? `${myName} (You)` : 'You',
      color: myColor,
      mirrored: facingMode === 'user',
    });
  }
  for (const remote of remoteStreams) {
    tiles.push({
      key: remote.peerId,
      isLocal: false,
      stream: remote.stream,
      name: remote.name,
      color: remote.color,
      mirrored: false,
    });
  }

  const totalFeeds = tiles.length;

  useEffect(() => {
    if (totalFeeds === 0 && minimized) {
      setMinimized(false);
    }
  }, [minimized, totalFeeds]);

  // Clean up sizes for disconnected peers
  useEffect(() => {
    const activeKeys = new Set(tiles.map((t) => t.key));
    setTileSizes((prev) => {
      let changed = false;
      const next: Record<string, TileSize> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (activeKeys.has(k)) {
          next[k] = v;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [localStream, remoteStreams]);

  if (totalFeeds === 0) return null;

  const getSize = (key: string): TileSize => tileSizes[key] || 'mini';

  const cycleSize = (key: string) => {
    setTileSizes((prev) => {
      const current = prev[key] || 'mini';
      const next: TileSize =
        current === 'mini' ? 'medium' : current === 'medium' ? 'full' : 'mini';
      const updated: Record<string, TileSize> = { ...prev };
      if (next === 'full') {
        for (const k of Object.keys(updated)) {
          if (k !== key && updated[k] === 'full') {
            updated[k] = 'medium';
          }
        }
      }
      updated[key] = next;
      return updated;
    });
  };

  const shrinkToMini = (key: string) => {
    setTileSizes((prev) => ({ ...prev, [key]: 'mini' }));
  };

  const fullTile = tiles.find((t) => getSize(t.key) === 'full') || null;

  if (fullTile) {
    return (
      <div
        className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-slate-950/90 p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-sm sm:p-6"
        role="dialog"
        aria-modal="true"
        aria-label={`Expanded camera view of ${fullTile.name}`}
      >
        <div className="mb-3 flex w-full max-w-4xl items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2 rounded-xl bg-slate-900/90 px-3 py-2 text-white border border-slate-700">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: fullTile.color }}
              aria-hidden="true"
            />
            <span className="truncate text-sm font-semibold">
              {fullTile.name}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {fullTile.isLocal && (
              <button
                type="button"
                onClick={onFlipCamera}
                aria-label="Flip front and rear camera"
                className="flex h-10 items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 px-3 text-xs font-semibold text-white transition-colors hover:bg-slate-800 active:scale-95"
              >
                <RefreshCw className="h-4 w-4" />
                <span>Flip Cam</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => shrinkToMini(fullTile.key)}
              className="flex h-10 items-center gap-1.5 rounded-xl bg-white px-3.5 text-xs font-semibold text-slate-900 shadow-lg transition-colors hover:bg-slate-100 active:scale-95"
            >
              <Minimize2 className="h-4 w-4 text-blue-600" />
              <span>Shrink / Back to Board</span>
            </button>
          </div>
        </div>

        <div
          onClick={() => cycleSize(fullTile.key)}
          className="relative flex min-h-0 w-full max-w-4xl flex-1 cursor-pointer items-center justify-center overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
          title="Tap video to return to mini corner view"
        >
          <StreamVideo
            stream={fullTile.stream}
            mirrored={fullTile.mirrored}
            fitContain
          />
        </div>
      </div>
    );
  }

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
    <div className="pointer-events-none absolute bottom-2.5 right-2.5 z-20 flex max-h-[calc(100%-1.5rem)] max-w-[calc(100%-1.25rem)] flex-col items-end gap-1.5">
      {/* Compact Hide/Minimize Bar */}
      <button
        type="button"
        onClick={() => setMinimized(true)}
        aria-label="Hide video tiles"
        title="Minimize camera tiles"
        className="pointer-events-auto flex h-7 shrink-0 items-center gap-1 rounded-full border border-slate-200 bg-white/95 px-2.5 text-[11px] font-semibold text-slate-700 shadow-sm backdrop-blur-sm transition-colors hover:bg-slate-50 active:scale-95"
      >
        <EyeOff className="h-3 w-3 text-slate-500" />
        <span>Hide Video</span>
        <ChevronDown className="h-3 w-3 text-slate-400" />
      </button>

      {/* Stacked Picture-in-Picture Tiles (Mini / Medium) */}
      <div className="flex flex-col items-end gap-1.5 overflow-y-auto no-scrollbar">
        {tiles.map((tile) => {
          const size = getSize(tile.key);
          const sizeClasses =
            size === 'medium'
              ? 'h-40 w-56 max-w-[calc(100vw-1.5rem)] sm:h-52 sm:w-72'
              : 'h-20 w-28 sm:h-28 sm:w-36';
          const nextLabel =
            size === 'mini'
              ? 'Expand to medium view'
              : 'Expand to full screen view';

          return (
            <div
              key={tile.key}
              onClick={() => cycleSize(tile.key)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  cycleSize(tile.key);
                }
              }}
              aria-label={`${tile.name} camera feed (${size}). Tap to resize.`}
              className={`pointer-events-auto relative shrink-0 cursor-pointer overflow-hidden rounded-xl border border-slate-200 bg-slate-900 shadow-lg transition-all duration-150 ${sizeClasses}`}
            >
              <StreamVideo stream={tile.stream} mirrored={tile.mirrored} />

              {/* Size / Expand Toggle Button (Mini -> Medium -> Full) */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  cycleSize(tile.key);
                }}
                aria-label={nextLabel}
                title={nextLabel}
                className="absolute left-1.5 top-1.5 flex h-7 w-7 items-center justify-center rounded-lg bg-slate-900/70 text-white backdrop-blur-xs transition-colors hover:bg-slate-900 active:scale-95"
              >
                <Maximize2 className="h-3.5 w-3.5" />
              </button>

              {/* Flip Camera Button (Local Front / Rear Doc Cam) */}
              {tile.isLocal && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onFlipCamera();
                  }}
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
              )}

              <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center gap-1.5 bg-gradient-to-t from-slate-950/85 via-slate-950/45 to-transparent px-2 pb-1 pt-3">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: tile.color }}
                  aria-hidden="true"
                />
                <span className="truncate text-[11px] font-medium text-white">
                  {tile.name}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
