import React, { useEffect, useRef, useState } from 'react';
import {
  Bold,
  Check,
  CheckSquare,
  Edit3,
  GripHorizontal,
  List,
  ListOrdered,
  Trash2,
} from 'lucide-react';
import type {
  CameraState,
  StickyColor,
  StickyNoteObject,
} from '../types/whiteboard';
import {
  applyFormatToTextarea,
  handleRichListKeyDown,
  toggleCheckboxAtLine,
  type RichFormatAction,
} from '../utils/listFormatter';
import { RichFormattedText } from './RichFormattedText';

const STICKY_THEMES: Record<
  StickyColor,
  {
    card: string;
    header: string;
    dot: string;
    label: string;
  }
> = {
  yellow: {
    card: 'border-amber-300 bg-amber-50/95',
    header: 'border-amber-200/80 bg-amber-100/85',
    dot: '#FDE047',
    label: 'Yellow',
  },
  blue: {
    card: 'border-sky-300 bg-sky-50/95',
    header: 'border-sky-200/80 bg-sky-100/85',
    dot: '#7DD3FC',
    label: 'Blue',
  },
  green: {
    card: 'border-emerald-300 bg-emerald-50/95',
    header: 'border-emerald-200/80 bg-emerald-100/85',
    dot: '#6EE7B7',
    label: 'Green',
  },
  pink: {
    card: 'border-rose-300 bg-rose-50/95',
    header: 'border-rose-200/80 bg-rose-100/85',
    dot: '#FDA4AF',
    label: 'Pink',
  },
};

const STICKY_COLORS: StickyColor[] = ['yellow', 'blue', 'green', 'pink'];

interface StickyCardProps {
  note: StickyNoteObject;
  isEditing: boolean;
  cameraRef: React.RefObject<CameraState>;
  onStartEdit: (id: string) => void;
  onStopEdit: () => void;
  onUpsert: (sticky: StickyNoteObject, recordUndo: boolean) => void;
  onRemove: (id: string) => void;
}

function StickyCard({
  note,
  isEditing,
  cameraRef,
  onStartEdit,
  onStopEdit,
  onUpsert,
  onRemove,
}: StickyCardProps) {
  const [titleDraft, setTitleDraft] = useState(note.title);
  const [contentDraft, setContentDraft] = useState(note.content);
  const [liveBox, setLiveBox] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const syncTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isEditing) {
      setTitleDraft(note.title);
      setContentDraft(note.content);
    }
  }, [isEditing, note.content, note.title]);

  useEffect(() => {
    return () => {
      if (syncTimerRef.current) {
        window.clearTimeout(syncTimerRef.current);
      }
    };
  }, []);

  const box = liveBox || {
    x: note.x,
    y: note.y,
    width: note.width,
    height: note.height,
  };

  const theme = STICKY_THEMES[note.color] || STICKY_THEMES.yellow;

  const scheduleSync = (nextTitle: string, nextContent: string) => {
    if (syncTimerRef.current) {
      window.clearTimeout(syncTimerRef.current);
    }
    syncTimerRef.current = window.setTimeout(() => {
      onUpsert(
        {
          ...note,
          title: nextTitle,
          content: nextContent,
          updatedAt: Date.now(),
        },
        false
      );
    }, 180);
  };

  const flushAndStopEdit = () => {
    if (syncTimerRef.current) {
      window.clearTimeout(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    if (titleDraft !== note.title || contentDraft !== note.content) {
      onUpsert(
        {
          ...note,
          title: titleDraft,
          content: contentDraft,
          updatedAt: Date.now(),
        },
        false
      );
    }
    onStopEdit();
  };

  const handleFormat = (action: RichFormatAction) => {
    const el = textareaRef.current;
    const result = applyFormatToTextarea(el, contentDraft, action);
    setContentDraft(result.nextValue);
    scheduleSync(titleDraft, result.nextValue);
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

  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, input, textarea')) return;
    e.preventDefault();
    e.stopPropagation();

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const origX = note.x;
    const origY = note.y;
    let lastX = origX;
    let lastY = origY;
    let lastEmit = 0;

    const handleMove = (ev: PointerEvent) => {
      const scale = Math.max(0.1, cameraRef.current?.scale || 1);
      lastX = Math.round(origX + (ev.clientX - startClientX) / scale);
      lastY = Math.round(origY + (ev.clientY - startClientY) / scale);
      setLiveBox({ x: lastX, y: lastY, width: note.width, height: note.height });

      const now = Date.now();
      if (now - lastEmit > 50) {
        lastEmit = now;
        onUpsert(
          {
            ...note,
            x: lastX,
            y: lastY,
            updatedAt: now,
          },
          false
        );
      }
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      setLiveBox(null);
      if (lastX !== origX || lastY !== origY) {
        onUpsert(
          {
            ...note,
            x: lastX,
            y: lastY,
            updatedAt: Date.now(),
          },
          false
        );
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  };

  const startResize = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const origW = note.width;
    const origH = note.height;
    let lastW = origW;
    let lastH = origH;
    let lastEmit = 0;

    const handleMove = (ev: PointerEvent) => {
      const scale = Math.max(0.1, cameraRef.current?.scale || 1);
      lastW = Math.max(
        210,
        Math.round(origW + (ev.clientX - startClientX) / scale)
      );
      lastH = Math.max(
        160,
        Math.round(origH + (ev.clientY - startClientY) / scale)
      );
      setLiveBox({ x: note.x, y: note.y, width: lastW, height: lastH });

      const now = Date.now();
      if (now - lastEmit > 50) {
        lastEmit = now;
        onUpsert(
          {
            ...note,
            width: lastW,
            height: lastH,
            updatedAt: now,
          },
          false
        );
      }
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
      setLiveBox(null);
      if (lastW !== origW || lastH !== origH) {
        onUpsert(
          {
            ...note,
            width: lastW,
            height: lastH,
            updatedAt: Date.now(),
          },
          false
        );
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      style={{
        left: `${box.x}px`,
        top: `${box.y}px`,
        width: `${box.width}px`,
        height: `${box.height}px`,
      }}
      className={`pointer-events-auto absolute flex flex-col overflow-hidden rounded-2xl border shadow-lg backdrop-blur-[2px] ${theme.card}`}
    >
      {/* Header / Drag Handle */}
      <div
        onPointerDown={startDrag}
        className={`flex shrink-0 cursor-grab items-center justify-between gap-1.5 border-b px-2.5 py-1.5 active:cursor-grabbing ${theme.header}`}
      >
        <div className="flex min-w-0 flex-1 items-center gap-1.5">
          <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          {isEditing ? (
            <input
              type="text"
              value={titleDraft}
              onChange={(e) => {
                setTitleDraft(e.target.value);
                scheduleSync(e.target.value, contentDraft);
              }}
              placeholder="Note title..."
              className="w-full min-w-0 rounded bg-white/80 px-1.5 py-0.5 text-xs font-bold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          ) : (
            <span className="truncate text-xs font-bold text-slate-900">
              {note.title || 'Sticky Note'}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {STICKY_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() =>
                onUpsert(
                  { ...note, color: c, updatedAt: Date.now() },
                  false
                )
              }
              aria-label={`Set sticky color ${STICKY_THEMES[c].label}`}
              className={`h-3.5 w-3.5 rounded-full border transition-transform ${
                note.color === c
                  ? 'scale-110 border-slate-700'
                  : 'border-slate-400/70'
              }`}
              style={{ backgroundColor: STICKY_THEMES[c].dot }}
            />
          ))}

          {isEditing ? (
            <button
              type="button"
              onClick={flushAndStopEdit}
              aria-label="Done editing sticky note"
              title="Done"
              className="ml-0.5 flex h-6 w-6 items-center justify-center rounded-md bg-blue-600 text-white hover:bg-blue-700"
            >
              <Check className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onStartEdit(note.id);
                window.setTimeout(() => textareaRef.current?.focus(), 30);
              }}
              aria-label="Edit sticky note"
              title="Edit sticky note"
              className="ml-0.5 flex h-6 w-6 items-center justify-center rounded-md text-slate-600 hover:bg-white/70 hover:text-slate-900"
            >
              <Edit3 className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => onRemove(note.id)}
            aria-label="Delete sticky note"
            title="Delete sticky note"
            className="flex h-6 w-6 items-center justify-center rounded-md text-slate-500 hover:bg-red-100 hover:text-red-600"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Formatting Toolbar (visible while editing) */}
      {isEditing && (
        <div className="flex shrink-0 items-center gap-1 border-b border-slate-900/10 bg-white/60 px-2 py-1">
          <button
            type="button"
            onClick={() => handleFormat('numbered')}
            title="Numbered list (1.)"
            aria-label="Numbered list"
            className="flex h-7 items-center gap-1 rounded px-1.5 text-xs font-semibold text-slate-700 hover:bg-white"
          >
            <ListOrdered className="h-3.5 w-3.5" />
            <span>1.</span>
          </button>
          <button
            type="button"
            onClick={() => handleFormat('bullet')}
            title="Bullet list"
            aria-label="Bullet list"
            className="flex h-7 items-center gap-1 rounded px-1.5 text-xs font-semibold text-slate-700 hover:bg-white"
          >
            <List className="h-3.5 w-3.5" />
            <span>•</span>
          </button>
          <button
            type="button"
            onClick={() => handleFormat('checkbox')}
            title="Checklist"
            aria-label="Checklist"
            className="flex h-7 items-center gap-1 rounded px-1.5 text-xs font-semibold text-slate-700 hover:bg-white"
          >
            <CheckSquare className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => handleFormat('bold')}
            title="Bold (**text**)"
            aria-label="Bold"
            className="flex h-7 items-center justify-center rounded px-1.5 text-xs font-bold text-slate-700 hover:bg-white"
          >
            <Bold className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Body */}
      <div
        onDoubleClick={() => {
          if (!isEditing) {
            onStartEdit(note.id);
            window.setTimeout(() => textareaRef.current?.focus(), 30);
          }
        }}
        className="min-h-0 flex-1 overflow-y-auto px-3 py-2 select-text"
      >
        {isEditing ? (
          <textarea
            ref={textareaRef}
            value={contentDraft}
            onChange={(e) => {
              setContentDraft(e.target.value);
              scheduleSync(titleDraft, e.target.value);
            }}
            onKeyDown={(e) => {
              handleRichListKeyDown(e, contentDraft, (nextVal, sStart, sEnd) => {
                setContentDraft(nextVal);
                scheduleSync(titleDraft, nextVal);
                window.requestAnimationFrame(() => {
                  textareaRef.current?.setSelectionRange(sStart, sEnd);
                });
              });
            }}
            placeholder="Write note, 1. list, • bullet, or ☐ checklist..."
            className="h-full min-h-[90px] w-full resize-none bg-transparent text-sm leading-relaxed text-slate-800 placeholder:text-slate-400 focus:outline-none"
          />
        ) : (
          <RichFormattedText
            content={note.content}
            placeholder="Double-tap or tap Edit to write..."
            onToggleCheckbox={(lineIdx) => {
              const updated = toggleCheckboxAtLine(note.content, lineIdx);
              if (updated !== note.content) {
                onUpsert(
                  { ...note, content: updated, updatedAt: Date.now() },
                  false
                );
              }
            }}
          />
        )}
      </div>

      {/* Bottom-Right Resize Grip */}
      <button
        type="button"
        onPointerDown={startResize}
        aria-label="Resize sticky note"
        title="Drag to resize"
        className="absolute bottom-0.5 right-0.5 flex h-5 w-5 cursor-nwse-resize items-end justify-end p-1 text-slate-400 hover:text-slate-700"
      >
        <span className="block h-2.5 w-2.5 border-b-2 border-r-2 border-current" />
      </button>
    </div>
  );
}

interface StickyNotesOverlayProps {
  stickyNotes: StickyNoteObject[];
  editingStickyId: string | null;
  cameraRef: React.RefObject<CameraState>;
  layerRef: React.RefObject<HTMLDivElement | null>;
  onStartEdit: (id: string) => void;
  onStopEdit: () => void;
  onUpsertSticky: (sticky: StickyNoteObject, recordUndo: boolean) => void;
  onRemoveSticky: (id: string) => void;
}

export function StickyNotesOverlay({
  stickyNotes,
  editingStickyId,
  cameraRef,
  layerRef,
  onStartEdit,
  onStopEdit,
  onUpsertSticky,
  onRemoveSticky,
}: StickyNotesOverlayProps) {
  if (stickyNotes.length === 0) return null;

  return (
    <div
      ref={layerRef}
      style={{
        transform: `translate(${cameraRef.current.offsetX}px, ${cameraRef.current.offsetY}px) scale(${cameraRef.current.scale})`,
        transformOrigin: '0 0',
      }}
      className="pointer-events-none absolute left-0 top-0 z-10"
    >
      {stickyNotes.map((note) => (
        <StickyCard
          key={note.id}
          note={note}
          isEditing={editingStickyId === note.id}
          cameraRef={cameraRef}
          onStartEdit={onStartEdit}
          onStopEdit={onStopEdit}
          onUpsert={onUpsertSticky}
          onRemove={onRemoveSticky}
        />
      ))}
    </div>
  );
}
