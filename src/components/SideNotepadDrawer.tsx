import { useEffect, useRef, useState } from 'react';
import {
  Bold,
  BookOpen,
  CheckSquare,
  Edit3,
  Eye,
  List,
  ListOrdered,
  X,
} from 'lucide-react';
import type { SideNoteData } from '../types/whiteboard';
import {
  applyFormatToTextarea,
  handleRichListKeyDown,
  toggleCheckboxAtLine,
  type RichFormatAction,
} from '../utils/listFormatter';
import { RichFormattedText } from './RichFormattedText';

interface SideNotepadDrawerProps {
  isOpen: boolean;
  pageName: string;
  sideNote: SideNoteData;
  onChangeContent: (content: string) => void;
  onClose: () => void;
}

export function SideNotepadDrawer({
  isOpen,
  pageName,
  sideNote,
  onChangeContent,
  onClose,
}: SideNotepadDrawerProps) {
  const [mode, setMode] = useState<'edit' | 'checklist'>('edit');
  const [draft, setDraft] = useState(sideNote.content);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const debounceTimerRef = useRef<number | null>(null);
  const isTypingRef = useRef(false);

  // Sync incoming remote updates when not actively mid-keystroke
  useEffect(() => {
    if (!isTypingRef.current) {
      setDraft(sideNote.content);
    }
  }, [pageName, sideNote.content]);

  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  if (!isOpen) return null;

  const commitValue = (nextVal: string) => {
    setDraft(nextVal);
    isTypingRef.current = true;
    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = window.setTimeout(() => {
      isTypingRef.current = false;
      onChangeContent(nextVal);
    }, 220);
  };

  const handleFormat = (action: RichFormatAction) => {
    setMode('edit');
    const result = applyFormatToTextarea(textareaRef.current, draft, action);
    commitValue(result.nextValue);
    window.requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(
          result.nextSelectionStart,
          result.nextSelectionEnd
        );
      }
    });
  };

  const formattedUpdatedAt =
    sideNote.updatedAt > 0
      ? new Date(sideNote.updatedAt).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        })
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-slate-900/25 backdrop-blur-[1px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${pageName} Side Notepad`}
    >
      <aside
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-sm flex-col border-l border-slate-200 bg-white shadow-2xl pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700">
              <BookOpen className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate font-[var(--font-display)] text-sm font-bold text-slate-900">
                {pageName} Notes
              </h2>
              <p className="truncate text-[11px] text-slate-500">
                {formattedUpdatedAt
                  ? `Edited ${formattedUpdatedAt}${sideNote.updatedBy ? ` by ${sideNote.updatedBy}` : ''}`
                  : 'Synced live across this page'}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() =>
                setMode((prev) => (prev === 'edit' ? 'checklist' : 'edit'))
              }
              title={
                mode === 'edit'
                  ? 'Preview & toggle checkboxes'
                  : 'Switch to edit mode'
              }
              className={`flex h-9 items-center gap-1 rounded-xl border px-2.5 text-xs font-semibold transition-colors ${
                mode === 'checklist'
                  ? 'border-blue-300 bg-blue-50 text-blue-700'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {mode === 'edit' ? (
                <>
                  <Eye className="h-3.5 w-3.5" />
                  <span>Check</span>
                </>
              ) : (
                <>
                  <Edit3 className="h-3.5 w-3.5" />
                  <span>Edit</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close side notepad"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 hover:text-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Formatting Toolbar */}
        <div className="flex items-center gap-1 border-b border-slate-200 bg-slate-50 px-3 py-1.5">
          <button
            type="button"
            onClick={() => handleFormat('numbered')}
            title="Numbered list (1. 2. 3.)"
            className="flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <ListOrdered className="h-3.5 w-3.5" />
            <span>1.</span>
          </button>

          <button
            type="button"
            onClick={() => handleFormat('bullet')}
            title="Bullet list (•)"
            className="flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <List className="h-3.5 w-3.5" />
            <span>•</span>
          </button>

          <button
            type="button"
            onClick={() => handleFormat('checkbox')}
            title="Checklist (☐)"
            className="flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            <CheckSquare className="h-3.5 w-3.5" />
            <span>☐</span>
          </button>

          <button
            type="button"
            onClick={() => handleFormat('bold')}
            title="Bold (**text**)"
            className="flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-700 hover:bg-slate-100"
          >
            <Bold className="h-3.5 w-3.5" />
            <span>B</span>
          </button>
        </div>

        {/* Lined Notebook Body */}
        <div className="min-h-0 flex-1 overflow-y-auto bg-amber-50/25 px-4 py-3">
          {mode === 'edit' ? (
            <textarea
              ref={textareaRef}
              value={draft}
              onChange={(e) => commitValue(e.target.value)}
              onBlur={() => {
                if (debounceTimerRef.current) {
                  window.clearTimeout(debounceTimerRef.current);
                  debounceTimerRef.current = null;
                }
                isTypingRef.current = false;
                if (draft !== sideNote.content) {
                  onChangeContent(draft);
                }
              }}
              onKeyDown={(e) => {
                handleRichListKeyDown(e, draft, (nextVal, sStart, sEnd) => {
                  commitValue(nextVal);
                  window.requestAnimationFrame(() => {
                    textareaRef.current?.setSelectionRange(sStart, sEnd);
                  });
                });
              }}
              placeholder={`Study notes for ${pageName}...\n\nTip: Use 1., •, ☐ checklists, or **bold** text.`}
              className="h-full min-h-[260px] w-full resize-none rounded-xl border border-blue-100 bg-white px-3.5 py-3 text-sm leading-7 text-slate-800 placeholder:text-slate-400 focus:border-blue-400 focus:outline-none"
            />
          ) : (
            <div className="min-h-[260px] rounded-xl border border-blue-100 bg-white px-3.5 py-3">
              <RichFormattedText
                content={draft}
                lined
                placeholder={`No notes on ${pageName} yet. Switch to Edit to add notes or checklists.`}
                onToggleCheckbox={(lineIdx) => {
                  const next = toggleCheckboxAtLine(draft, lineIdx);
                  setDraft(next);
                  isTypingRef.current = false;
                  onChangeContent(next);
                }}
              />
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
