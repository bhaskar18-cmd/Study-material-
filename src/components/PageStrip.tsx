import {
  AlignJustify,
  ChevronLeft,
  ChevronRight,
  File,
  Grid3x3,
  Moon,
  Plus,
  X,
} from 'lucide-react';
import type { BackgroundStyle, BoardPage } from '../types/whiteboard';

interface PageStripProps {
  boards: BoardPage[];
  activeBoardId: string;
  activeBackground: BackgroundStyle;
  onSelectPage: (boardId: string) => void;
  onAddPage: () => void;
  onDeletePage: (boardId: string) => void;
  onChangeBackground: (style: BackgroundStyle) => void;
}

const BACKGROUNDS: Array<{
  id: BackgroundStyle;
  label: string;
  icon: React.ReactNode;
}> = [
  { id: 'blank', label: 'Blank white', icon: <File className="h-3.5 w-3.5" /> },
  {
    id: 'ruled',
    label: 'Ruled lines',
    icon: <AlignJustify className="h-3.5 w-3.5" />,
  },
  {
    id: 'grid',
    label: 'Graph grid',
    icon: <Grid3x3 className="h-3.5 w-3.5" />,
  },
  {
    id: 'blackboard',
    label: 'Dark blackboard',
    icon: <Moon className="h-3.5 w-3.5" />,
  },
];

export function PageStrip({
  boards,
  activeBoardId,
  activeBackground,
  onSelectPage,
  onAddPage,
  onDeletePage,
  onChangeBackground,
}: PageStripProps) {
  const activeIdx = Math.max(
    0,
    boards.findIndex((b) => b.id === activeBoardId)
  );
  const canGoPrev = activeIdx > 0;
  const canGoNext = activeIdx < boards.length - 1;

  return (
    <div className="z-20 shrink-0 border-b border-slate-200 bg-slate-50/90 pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      <div className="flex h-11 items-center justify-between gap-2 overflow-x-auto px-2.5 no-scrollbar sm:px-4">
        {/* Left: Prev / Page Tabs / Next / + New Page */}
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            disabled={!canGoPrev}
            onClick={() => canGoPrev && onSelectPage(boards[activeIdx - 1].id)}
            aria-label="Previous board page"
            title="Previous page"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-35"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-1">
            {boards.map((page, idx) => {
              const isActive = page.id === activeBoardId;
              return (
                <div
                  key={page.id}
                  className={`flex h-9 shrink-0 items-center rounded-lg border text-xs font-semibold transition-colors ${
                    isActive
                      ? 'border-blue-600 bg-blue-600 text-white shadow-xs'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectPage(page.id)}
                    className="h-full px-2.5 whitespace-nowrap"
                  >
                    {page.name || `Page ${idx + 1}`}
                  </button>
                  {boards.length > 1 && isActive && (
                    <button
                      type="button"
                      onClick={() => onDeletePage(page.id)}
                      aria-label={`Delete ${page.name}`}
                      title={`Delete ${page.name}`}
                      className="mr-1 flex h-6 w-6 items-center justify-center rounded-md text-blue-100 hover:bg-blue-700 hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <button
            type="button"
            disabled={!canGoNext}
            onClick={() => canGoNext && onSelectPage(boards[activeIdx + 1].id)}
            aria-label="Next board page"
            title="Next page"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 transition-colors hover:bg-slate-100 disabled:opacity-35"
          >
            <ChevronRight className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onAddPage}
            aria-label="Add new page"
            title="New Page"
            className="flex h-9 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-blue-600 transition-colors hover:bg-blue-50 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New Page</span>
          </button>
        </div>

        {/* Right: Background Grid Style Toggle */}
        <div
          className="flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white p-0.5"
          role="group"
          aria-label="Page background style"
        >
          {BACKGROUNDS.map((bg) => {
            const active = activeBackground === bg.id;
            return (
              <button
                key={bg.id}
                type="button"
                onClick={() => onChangeBackground(bg.id)}
                title={bg.label}
                aria-label={bg.label}
                aria-pressed={active}
                className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
                  active
                    ? bg.id === 'blackboard'
                      ? 'bg-slate-900 text-white'
                      : 'bg-blue-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {bg.icon}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
