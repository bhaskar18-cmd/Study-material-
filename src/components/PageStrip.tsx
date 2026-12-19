import React, { useMemo, useState } from 'react';
import {
  AlignJustify,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Edit2,
  File,
  Grid3x3,
  Grip,
  Maximize,
  Moon,
  Plus,
  Search,
  Star,
  X,
} from 'lucide-react';
import type { BackgroundStyle, BoardPage } from '../types/whiteboard';

interface PageStripProps {
  boards: BoardPage[];
  activeBoardId: string;
  activeBackground: BackgroundStyle;
  sideNotepadOpen: boolean;
  hasActiveSideNote: boolean;
  onSelectPage: (boardId: string) => void;
  onAddPage: () => void;
  onDeletePage: (boardId: string) => void;
  onRenamePage: (boardId: string, name: string) => void;
  onToggleStar: (boardId: string, starred: boolean) => void;
  onChangeBackground: (style: BackgroundStyle) => void;
  onToggleSideNotepad: () => void;
  onEnterFocusMode: () => void;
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
    id: 'dotted',
    label: 'Dotted grid',
    icon: <Grip className="h-3.5 w-3.5" />,
  },
  {
    id: 'cornell',
    label: 'Cornell notes',
    icon: <Columns2 className="h-3.5 w-3.5" />,
  },
  {
    id: 'blackboard',
    label: 'Dark blackboard',
    icon: <Moon className="h-3.5 w-3.5" />,
  },
];

interface SearchHit {
  boardId: string;
  pageName: string;
  starred: boolean;
  matchType: string;
  snippet: string;
}

export function PageStrip({
  boards,
  activeBoardId,
  activeBackground,
  sideNotepadOpen,
  hasActiveSideNote,
  onSelectPage,
  onAddPage,
  onDeletePage,
  onRenamePage,
  onToggleStar,
  onChangeBackground,
  onToggleSideNotepad,
  onEnterFocusMode,
}: PageStripProps) {
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [starredOnly, setStarredOnly] = useState(false);

  const activeIdx = Math.max(
    0,
    boards.findIndex((b) => b.id === activeBoardId)
  );
  const canGoPrev = activeIdx > 0;
  const canGoNext = activeIdx < boards.length - 1;

  const commitRename = () => {
    if (renamingId && renameDraft.trim()) {
      onRenamePage(renamingId, renameDraft.trim());
    }
    setRenamingId(null);
  };

  const searchResults = useMemo<SearchHit[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    const hits: SearchHit[] = [];

    for (const page of boards) {
      if (starredOnly && !page.starred) continue;

      if (!q) {
        hits.push({
          boardId: page.id,
          pageName: page.name,
          starred: Boolean(page.starred),
          matchType: 'Page',
          snippet:
            page.stickyNotes.length > 0 || page.textItems.length > 0
              ? `${page.stickyNotes.length} sticky · ${page.textItems.length} text notes`
              : page.sideNote?.content.trim()
                ? page.sideNote.content.trim().slice(0, 60)
                : 'Empty canvas',
        });
        continue;
      }

      if (page.name.toLowerCase().includes(q)) {
        hits.push({
          boardId: page.id,
          pageName: page.name,
          starred: Boolean(page.starred),
          matchType: 'Page name',
          snippet: page.name,
        });
        continue;
      }

      const matchingSticky = page.stickyNotes.find(
        (s) =>
          s.title.toLowerCase().includes(q) ||
          s.content.toLowerCase().includes(q)
      );
      if (matchingSticky) {
        hits.push({
          boardId: page.id,
          pageName: page.name,
          starred: Boolean(page.starred),
          matchType: 'Sticky note',
          snippet:
            matchingSticky.title && matchingSticky.title.toLowerCase().includes(q)
              ? matchingSticky.title
              : matchingSticky.content.slice(0, 70),
        });
        continue;
      }

      const matchingText = page.textItems.find((t) =>
        t.text.toLowerCase().includes(q)
      );
      if (matchingText) {
        hits.push({
          boardId: page.id,
          pageName: page.name,
          starred: Boolean(page.starred),
          matchType: 'Canvas text',
          snippet: matchingText.text.slice(0, 70),
        });
        continue;
      }

      if (page.sideNote?.content.toLowerCase().includes(q)) {
        hits.push({
          boardId: page.id,
          pageName: page.name,
          starred: Boolean(page.starred),
          matchType: 'Side notes',
          snippet: page.sideNote.content.slice(0, 70),
        });
      }
    }

    return hits;
  }, [boards, searchQuery, starredOnly]);

  return (
    <div className="relative z-20 shrink-0 border-b border-slate-200 bg-slate-50/90 pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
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
              const isRenaming = renamingId === page.id;

              if (isRenaming) {
                return (
                  <form
                    key={page.id}
                    onSubmit={(e) => {
                      e.preventDefault();
                      commitRename();
                    }}
                    className="flex h-9 shrink-0 items-center rounded-lg border border-blue-600 bg-white px-1.5"
                  >
                    <input
                      type="text"
                      autoFocus
                      maxLength={36}
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onBlur={commitRename}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          setRenamingId(null);
                        }
                      }}
                      aria-label="Rename page"
                      className="w-28 bg-transparent text-xs font-semibold text-slate-900 focus:outline-none"
                    />
                  </form>
                );
              }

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
                    onClick={() => onToggleStar(page.id, !page.starred)}
                    aria-label={
                      page.starred
                        ? `Unstar ${page.name}`
                        : `Star ${page.name}`
                    }
                    title={page.starred ? 'Bookmarked' : 'Star / bookmark page'}
                    className={`ml-1 flex h-6 w-6 items-center justify-center rounded-md transition-colors ${
                      page.starred
                        ? 'text-amber-400'
                        : isActive
                          ? 'text-blue-200 hover:text-white'
                          : 'text-slate-300 hover:text-amber-500'
                    }`}
                  >
                    <Star
                      className={`h-3.5 w-3.5 ${page.starred ? 'fill-amber-400' : ''}`}
                    />
                  </button>

                  <button
                    type="button"
                    onClick={() => onSelectPage(page.id)}
                    onDoubleClick={() => {
                      setRenamingId(page.id);
                      setRenameDraft(page.name || `Page ${idx + 1}`);
                    }}
                    className="h-full px-1.5 whitespace-nowrap"
                  >
                    {page.name || `Page ${idx + 1}`}
                  </button>

                  {isActive && (
                    <button
                      type="button"
                      onClick={() => {
                        setRenamingId(page.id);
                        setRenameDraft(page.name || `Page ${idx + 1}`);
                      }}
                      aria-label={`Rename ${page.name}`}
                      title="Rename page"
                      className="flex h-6 w-6 items-center justify-center rounded-md text-blue-100 hover:bg-blue-700 hover:text-white"
                    >
                      <Edit2 className="h-3 w-3" />
                    </button>
                  )}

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

          <button
            type="button"
            onClick={() => setSearchOpen((prev) => !prev)}
            aria-label="Search pages and notes"
            aria-expanded={searchOpen}
            title="Search pages, sticky notes & text"
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border transition-colors ${
              searchOpen
                ? 'border-blue-600 bg-blue-600 text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            <Search className="h-4 w-4" />
          </button>
        </div>

        {/* Right: Background Template Picker + Side Notepad + Focus Mode */}
        <div className="flex shrink-0 items-center gap-1.5">
          <div
            className="flex shrink-0 items-center gap-0.5 rounded-xl border border-slate-200 bg-white p-0.5"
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

          <button
            type="button"
            onClick={onToggleSideNotepad}
            aria-label="Toggle per-page side notepad"
            aria-pressed={sideNotepadOpen}
            title="Page Side Notepad"
            className={`relative flex h-9 shrink-0 items-center gap-1 rounded-lg border px-2.5 text-xs font-semibold transition-colors whitespace-nowrap ${
              sideNotepadOpen
                ? 'border-amber-400 bg-amber-50 text-amber-800'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Notes</span>
            {hasActiveSideNote && !sideNotepadOpen && (
              <span
                className="h-1.5 w-1.5 rounded-full bg-amber-500"
                aria-hidden="true"
              />
            )}
          </button>

          <button
            type="button"
            onClick={onEnterFocusMode}
            aria-label="Enter distraction-free Focus Mode"
            title="Focus / Presentation Mode"
            className="flex h-9 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 whitespace-nowrap"
          >
            <Maximize className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Focus</span>
          </button>
        </div>
      </div>

      {/* Quick Page / Sticky / Text Search Popover */}
      {searchOpen && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setSearchOpen(false)}
            aria-hidden="true"
          />
          <div
            role="dialog"
            aria-label="Search pages and notes"
            className="absolute left-2 right-2 top-12 z-50 rounded-2xl border border-slate-200 bg-white p-3 shadow-2xl sm:left-4 sm:right-auto sm:w-96"
          >
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search pages, sticky notes, text..."
                  className="h-9 w-full rounded-xl border border-slate-200 bg-slate-50 pl-8 pr-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={() => setStarredOnly((prev) => !prev)}
                aria-pressed={starredOnly}
                title="Show starred pages only"
                className={`flex h-9 shrink-0 items-center gap-1 rounded-xl border px-2.5 text-xs font-semibold transition-colors ${
                  starredOnly
                    ? 'border-amber-300 bg-amber-50 text-amber-800'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Star
                  className={`h-3.5 w-3.5 ${starredOnly ? 'fill-amber-400 text-amber-500' : ''}`}
                />
                <span>Starred</span>
              </button>
            </div>

            <div className="mt-2 max-h-60 space-y-1 overflow-y-auto">
              {searchResults.length === 0 ? (
                <p className="py-4 text-center text-xs text-slate-400">
                  No matching pages or notes found.
                </p>
              ) : (
                searchResults.map((hit) => {
                  const isCurrent = hit.boardId === activeBoardId;
                  return (
                    <button
                      key={hit.boardId}
                      type="button"
                      onClick={() => {
                        onSelectPage(hit.boardId);
                        setSearchOpen(false);
                      }}
                      className={`flex w-full items-start justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${
                        isCurrent
                          ? 'border-blue-200 bg-blue-50/70'
                          : 'border-slate-100 bg-slate-50/60 hover:bg-slate-100'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          {hit.starred && (
                            <Star className="h-3 w-3 shrink-0 fill-amber-400 text-amber-500" />
                          )}
                          <span className="truncate text-xs font-bold text-slate-900">
                            {hit.pageName}
                          </span>
                          <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-slate-500 border border-slate-200">
                            {hit.matchType}
                          </span>
                        </div>
                        <p className="mt-0.5 truncate text-[11px] text-slate-600">
                          {hit.snippet}
                        </p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
