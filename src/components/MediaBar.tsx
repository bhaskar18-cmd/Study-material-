import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Image as ImageIcon,
  Layers,
  Loader2,
  Trash2,
} from 'lucide-react';
import type { MediaObject } from '../types/whiteboard';

interface MediaBarProps {
  media: MediaObject;
  totalCount: number;
  activeIndex: number;
  canControlPages: boolean;
  isRenderingPage: boolean;
  clearInkOnPageChange: boolean;
  onCycleMedia: () => void;
  onToggleClearInk: (next: boolean) => void;
  onPrevPage: () => void;
  onNextPage: () => void;
  onRemoveMedia: () => void;
}

export function MediaBar({
  media,
  totalCount,
  activeIndex,
  canControlPages,
  isRenderingPage,
  clearInkOnPageChange,
  onCycleMedia,
  onToggleClearInk,
  onPrevPage,
  onNextPage,
  onRemoveMedia,
}: MediaBarProps) {
  const isPdf = media.type === 'pdf-page';
  const currentPage = media.page || 1;
  const totalPages = media.totalPages || 1;

  return (
    <div className="border-b border-slate-100 bg-slate-50/90 px-2.5 py-1.5 sm:px-4">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 overflow-x-auto no-scrollbar">
        {/* Selected item label (tap to cycle when multiple items exist) */}
        <button
          type="button"
          onClick={onCycleMedia}
          disabled={totalCount <= 1}
          title={
            totalCount > 1
              ? 'Tap to switch active image or PDF'
              : media.fileName
          }
          className={`flex h-10 min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl px-2 text-xs text-slate-700 transition-colors ${
            totalCount > 1
              ? 'border border-slate-200 bg-white hover:bg-slate-100 active:scale-95'
              : ''
          }`}
        >
          {isPdf ? (
            <FileText className="h-4 w-4 shrink-0 text-blue-600" />
          ) : (
            <ImageIcon className="h-4 w-4 shrink-0 text-blue-600" />
          )}
          <span className="max-w-[110px] truncate font-medium sm:max-w-[200px]">
            {media.fileName}
          </span>
          {totalCount > 1 && (
            <span className="flex items-center gap-1 font-mono text-[11px] font-semibold text-blue-600 tabular-nums whitespace-nowrap">
              <Layers className="h-3 w-3" />
              {activeIndex + 1}/{totalCount}
            </span>
          )}
          {isRenderingPage && (
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-blue-600" />
          )}
        </button>

        {/* Page navigation + Remove Selected Media */}
        <div className="flex shrink-0 items-center gap-2">
          {isPdf && (
            <div className="flex items-center gap-1.5">
              {canControlPages && (
                <button
                  type="button"
                  onClick={onPrevPage}
                  disabled={currentPage <= 1 || isRenderingPage}
                  aria-label="Previous PDF page"
                  title="Previous page"
                  className="flex h-10 w-10 min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 active:scale-95 disabled:opacity-40"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
              )}

              <span className="px-1 font-mono text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                <span className="hidden sm:inline">Page </span>
                {currentPage} / {totalPages}
              </span>

              {canControlPages && (
                <button
                  type="button"
                  onClick={onNextPage}
                  disabled={currentPage >= totalPages || isRenderingPage}
                  aria-label="Next PDF page"
                  title="Next page"
                  className="flex h-10 w-10 min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 active:scale-95 disabled:opacity-40"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              )}

              {canControlPages && (
                <label className="flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 select-none hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={clearInkOnPageChange}
                    onChange={(e) => onToggleClearInk(e.target.checked)}
                    className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                  <span className="whitespace-nowrap">Clear ink</span>
                </label>
              )}
            </div>
          )}

          <button
            type="button"
            onClick={onRemoveMedia}
            aria-label="Remove selected media"
            className="flex h-10 min-h-[40px] items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-2.5 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100 active:scale-95 whitespace-nowrap shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Remove</span>
          </button>
        </div>
      </div>
    </div>
  );
}
