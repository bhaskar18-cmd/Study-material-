import React, { useRef } from 'react';
import {
  ArrowUpRight,
  Circle,
  Eraser,
  Hand,
  Highlighter,
  ImagePlus,
  Minus,
  Move,
  Pen,
  RotateCcw,
  Shapes,
  Sparkles,
  Square,
  StickyNote,
  Trash2,
  Type,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  INK_COLORS,
  type MediaObject,
  type ShapeObject,
  type ShapeType,
  type ToolType,
} from '../types/whiteboard';
import { MediaBar } from './MediaBar';

interface BottomToolbarProps {
  activeTool: ToolType;
  lastShape: ShapeType;
  inkColor: string;
  penSize: number;
  highlighterSize: number;
  shapeSize: number;
  eraserSize: number;
  mediaItems: MediaObject[];
  hasShapes: boolean;
  activeMedia: MediaObject | null;
  activeMediaIndex: number;
  selectedShape: ShapeObject | null;
  canControlPdfPages: boolean;
  isRenderingPage: boolean;
  clearInkOnPageChange: boolean;
  scale: number;
  onSelectTool: (tool: ToolType) => void;
  onSelectShape: (shape: ShapeType) => void;
  onSelectColor: (hex: string) => void;
  onChangePenSize: (size: number) => void;
  onChangeHighlighterSize: (size: number) => void;
  onChangeShapeSize: (size: number) => void;
  onChangeEraserSize: (size: number) => void;
  onUndo: () => void;
  onAddStickyNote: () => void;
  onUploadFiles: (files: File[]) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetView: () => void;
  onCycleMedia: () => void;
  onToggleClearInk: (next: boolean) => void;
  onPrevPage: () => void;
  onNextPage: () => void;
  onRemoveMedia: () => void;
  onDeleteSelectedShape: () => void;
  onDeselectShape: () => void;
}

function isShapeTool(tool: ToolType): tool is ShapeType {
  return (
    tool === 'line' ||
    tool === 'arrow' ||
    tool === 'rect' ||
    tool === 'ellipse'
  );
}

const SHAPE_OPTIONS: Array<{
  id: ShapeType;
  label: string;
  icon: React.ReactNode;
}> = [
  { id: 'line', label: 'Line', icon: <Minus className="h-4 w-4" /> },
  { id: 'arrow', label: 'Arrow', icon: <ArrowUpRight className="h-4 w-4" /> },
  { id: 'rect', label: 'Rect', icon: <Square className="h-4 w-4" /> },
  { id: 'ellipse', label: 'Circle', icon: <Circle className="h-4 w-4" /> },
];

const SHAPE_LABELS: Record<ShapeType, string> = {
  line: 'Line',
  arrow: 'Arrow',
  rect: 'Rectangle',
  ellipse: 'Circle',
};

export function BottomToolbar({
  activeTool,
  lastShape,
  inkColor,
  penSize,
  highlighterSize,
  shapeSize,
  eraserSize,
  mediaItems,
  hasShapes,
  activeMedia,
  activeMediaIndex,
  selectedShape,
  canControlPdfPages,
  isRenderingPage,
  clearInkOnPageChange,
  scale,
  onSelectTool,
  onSelectShape,
  onSelectColor,
  onChangePenSize,
  onChangeHighlighterSize,
  onChangeShapeSize,
  onChangeEraserSize,
  onUndo,
  onAddStickyNote,
  onUploadFiles,
  onZoomIn,
  onZoomOut,
  onResetView,
  onCycleMedia,
  onToggleClearInk,
  onPrevPage,
  onNextPage,
  onRemoveMedia,
  onDeleteSelectedShape,
  onDeselectShape,
}: BottomToolbarProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (files.length > 0) {
      onUploadFiles(files);
    }
    e.target.value = '';
  };

  const hasMedia = mediaItems.length > 0;
  const shapeActive = isShapeTool(activeTool);

  const tools: Array<{
    id: ToolType | 'shapesMenu';
    label: string;
    icon: React.ReactNode;
    isActive: boolean;
    disabled?: boolean;
    onClick: () => void;
  }> = [
    {
      id: 'pen',
      label: 'Pen',
      icon: <Pen className="h-4 w-4" />,
      isActive: activeTool === 'pen',
      onClick: () => onSelectTool('pen'),
    },
    {
      id: 'highlighter',
      label: 'Highlight',
      icon: <Highlighter className="h-4 w-4" />,
      isActive: activeTool === 'highlighter',
      onClick: () => onSelectTool('highlighter'),
    },
    {
      id: 'shapesMenu',
      label: 'Shapes',
      icon: <Shapes className="h-4 w-4" />,
      isActive: shapeActive,
      onClick: () => onSelectTool(shapeActive ? activeTool : lastShape),
    },
    {
      id: 'laser',
      label: 'Laser',
      icon: <Sparkles className="h-4 w-4" />,
      isActive: activeTool === 'laser',
      onClick: () => onSelectTool('laser'),
    },
    {
      id: 'eraser',
      label: 'Eraser',
      icon: <Eraser className="h-4 w-4" />,
      isActive: activeTool === 'eraser',
      onClick: () => onSelectTool('eraser'),
    },
    {
      id: 'text',
      label: 'Text',
      icon: <Type className="h-4 w-4" />,
      isActive: activeTool === 'text',
      onClick: () => onSelectTool('text'),
    },
    {
      id: 'pan',
      label: 'Pan',
      icon: <Hand className="h-4 w-4" />,
      isActive: activeTool === 'pan',
      onClick: () => onSelectTool('pan'),
    },
    {
      id: 'moveMedia',
      label: 'Move',
      icon: <Move className="h-4 w-4" />,
      isActive: activeTool === 'moveMedia',
      disabled: !hasMedia && !hasShapes,
      onClick: () => onSelectTool('moveMedia'),
    },
  ];

  const zoomPercent = Math.round(scale * 100);

  const renderColorDots = () => (
    <div className="flex items-center justify-between gap-1 overflow-x-auto no-scrollbar sm:justify-end sm:gap-1">
      {INK_COLORS.map((c) => {
        const selected = inkColor === c.hex;
        return (
          <button
            key={c.hex}
            type="button"
            aria-label={`Ink color ${c.name}`}
            title={c.name}
            onClick={() => onSelectColor(c.hex)}
            className="flex h-10 w-9 min-h-[40px] min-w-[34px] shrink-0 items-center justify-center rounded-xl transition-transform active:scale-90 sm:w-8"
          >
            <span
              className={`block h-5 w-5 rounded-full border-2 transition-transform sm:h-5 sm:w-5 ${
                selected
                  ? 'scale-110 border-blue-600 ring-2 ring-blue-200'
                  : 'border-slate-300'
              }`}
              style={{ backgroundColor: c.hex }}
            />
          </button>
        );
      })}
    </div>
  );

  return (
    <footer className="z-30 shrink-0 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,application/pdf"
        multiple
        onChange={handleFileChange}
        className="hidden"
      />

      {/* Contextual Sub-Bar 1 (In-Flow): Loaded Image/PDF Controls */}
      {activeMedia && (
        <MediaBar
          media={activeMedia}
          totalCount={mediaItems.length}
          activeIndex={activeMediaIndex}
          canControlPages={canControlPdfPages}
          isRenderingPage={isRenderingPage}
          clearInkOnPageChange={clearInkOnPageChange}
          onCycleMedia={onCycleMedia}
          onToggleClearInk={onToggleClearInk}
          onPrevPage={onPrevPage}
          onNextPage={onNextPage}
          onRemoveMedia={onRemoveMedia}
        />
      )}

      {/* Contextual Sub-Bar 1b (In-Flow): Selected Shape Delete Controls */}
      {activeTool === 'moveMedia' && selectedShape && (
        <div className="border-b border-slate-100 bg-blue-50/70 px-2.5 py-1.5 sm:px-4">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2">
              <span
                className="h-3.5 w-3.5 shrink-0 rounded-full border border-slate-300"
                style={{ backgroundColor: selectedShape.color }}
                aria-hidden="true"
              />
              <span className="truncate text-xs font-semibold text-slate-800">
                Selected {SHAPE_LABELS[selectedShape.type]}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={onDeleteSelectedShape}
                aria-label={`Delete selected ${SHAPE_LABELS[selectedShape.type].toLowerCase()}`}
                title="Delete selected shape (Delete / Backspace)"
                className="flex h-10 min-h-[40px] items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100 active:scale-95"
              >
                <Trash2 className="h-4 w-4" />
                <span>Delete</span>
              </button>

              <button
                type="button"
                onClick={onDeselectShape}
                aria-label="Deselect shape"
                title="Deselect shape"
                className="flex h-10 w-10 min-h-[40px] min-w-[40px] items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-100 active:scale-95"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Contextual Sub-Bar 2 (In-Flow): Pen / Highlighter / Shape / Eraser */}
      {activeTool === 'pen' && (
        <div className="border-b border-slate-100 bg-slate-50/70 px-2.5 py-1.5 sm:px-4">
          <div className="mx-auto flex max-w-5xl flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <div
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white"
                aria-hidden="true"
              >
                <span
                  className="block rounded-full border border-slate-200"
                  style={{
                    width: `${Math.max(3, penSize)}px`,
                    height: `${Math.max(3, penSize)}px`,
                    backgroundColor: inkColor,
                  }}
                />
              </div>

              <label
                htmlFor="pen-size-slider"
                className="shrink-0 text-xs font-semibold text-slate-600"
              >
                Pen
              </label>

              <input
                id="pen-size-slider"
                type="range"
                min={1}
                max={24}
                step={1}
                value={penSize}
                onChange={(e) => onChangePenSize(Number(e.target.value))}
                className="h-6 min-w-[90px] flex-1 cursor-pointer accent-blue-600"
              />

              <span className="w-10 shrink-0 text-right font-mono text-xs font-semibold text-slate-700 tabular-nums">
                {penSize}px
              </span>
            </div>

            {renderColorDots()}
          </div>
        </div>
      )}

      {activeTool === 'highlighter' && (
        <div className="border-b border-slate-100 bg-slate-50/70 px-2.5 py-1.5 sm:px-4">
          <div className="mx-auto flex max-w-5xl flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white"
                aria-hidden="true"
              >
                <span
                  className="block rounded-full"
                  style={{
                    width: `${Math.min(30, Math.max(10, Math.round(highlighterSize * 0.65)))}px`,
                    height: `${Math.min(30, Math.max(10, Math.round(highlighterSize * 0.65)))}px`,
                    backgroundColor: inkColor,
                    opacity: 0.35,
                  }}
                />
              </div>

              <label
                htmlFor="highlighter-size-slider"
                className="shrink-0 text-xs font-semibold text-slate-600"
              >
                Highlight
              </label>

              <input
                id="highlighter-size-slider"
                type="range"
                min={12}
                max={48}
                step={2}
                value={highlighterSize}
                onChange={(e) =>
                  onChangeHighlighterSize(Number(e.target.value))
                }
                className="h-6 min-w-[90px] flex-1 cursor-pointer accent-blue-600"
              />

              <span className="w-10 shrink-0 text-right font-mono text-xs font-semibold text-slate-700 tabular-nums">
                {highlighterSize}px
              </span>
            </div>

            {renderColorDots()}
          </div>
        </div>
      )}

      {shapeActive && (
        <div className="border-b border-slate-100 bg-slate-50/70 px-2.5 py-1.5 sm:px-4">
          <div className="mx-auto flex max-w-5xl flex-col gap-1.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
            <div className="flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
              {/* Shape type buttons */}
              <div className="flex shrink-0 items-center gap-1">
                {SHAPE_OPTIONS.map((opt) => {
                  const selected = activeTool === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => onSelectShape(opt.id)}
                      title={opt.label}
                      className={`flex h-9 min-h-[36px] items-center gap-1 rounded-lg px-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        selected
                          ? 'bg-blue-600 text-white'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {opt.icon}
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Shape stroke width */}
              <div className="flex min-w-[120px] flex-1 items-center gap-2">
                <input
                  id="shape-size-slider"
                  type="range"
                  min={2}
                  max={16}
                  step={1}
                  aria-label="Shape line thickness"
                  value={shapeSize}
                  onChange={(e) => onChangeShapeSize(Number(e.target.value))}
                  className="h-6 min-w-[60px] flex-1 cursor-pointer accent-blue-600"
                />
                <span className="w-9 shrink-0 text-right font-mono text-xs font-semibold text-slate-700 tabular-nums">
                  {shapeSize}px
                </span>
              </div>
            </div>

            {renderColorDots()}
          </div>
        </div>
      )}

      {activeTool === 'eraser' && (
        <div className="border-b border-slate-100 bg-slate-50/70 px-2.5 py-1.5 sm:px-4">
          <div className="mx-auto flex max-w-5xl items-center gap-3">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white"
              aria-hidden="true"
            >
              <span
                className="block rounded-full border border-slate-500 bg-slate-100"
                style={{
                  width: `${Math.min(34, Math.max(8, Math.round(eraserSize * 0.58)))}px`,
                  height: `${Math.min(34, Math.max(8, Math.round(eraserSize * 0.58)))}px`,
                }}
              />
            </div>

            <label
              htmlFor="eraser-size-slider"
              className="shrink-0 text-xs font-semibold text-slate-600"
            >
              Eraser
            </label>

            <input
              id="eraser-size-slider"
              type="range"
              min={8}
              max={60}
              step={2}
              value={eraserSize}
              onChange={(e) => onChangeEraserSize(Number(e.target.value))}
              className="h-6 flex-1 cursor-pointer accent-blue-600"
            />

            <span className="w-12 shrink-0 text-right font-mono text-xs font-semibold text-slate-700 tabular-nums">
              {eraserSize}px
            </span>
          </div>
        </div>
      )}

      {/* Main Single-Row Horizontally Scrollable Toolbar */}
      <div className="px-2 py-1.5 sm:px-4">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-1 overflow-x-auto no-scrollbar">
          {/* Drawing, Shape, Laser & Navigation Tools */}
          <div className="flex shrink-0 items-center gap-1">
            {tools.map((tool) => (
              <button
                key={tool.id}
                type="button"
                disabled={tool.disabled}
                onClick={tool.onClick}
                title={
                  tool.disabled
                    ? 'Add an image, PDF, or shape first to select or move it'
                    : tool.label
                }
                className={`flex h-11 min-h-[40px] min-w-[46px] flex-col items-center justify-center rounded-xl px-2 text-[10px] font-medium transition-colors whitespace-nowrap shrink-0 sm:h-10 sm:flex-row sm:gap-1.5 sm:px-2.5 sm:text-xs ${
                  tool.isActive
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-700 hover:bg-slate-100 active:scale-95 disabled:opacity-35 disabled:hover:bg-transparent'
                }`}
              >
                {tool.icon}
                <span className="mt-0.5 sm:mt-0">{tool.label}</span>
              </button>
            ))}
          </div>

          <div
            className="mx-0.5 h-6 w-px shrink-0 bg-slate-200"
            aria-hidden="true"
          />

          {/* Sticky, Upload & Undo */}
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={onAddStickyNote}
              aria-label="Add sticky note card"
              title="Add Sticky Note"
              className="flex h-11 min-h-[40px] min-w-[46px] flex-col items-center justify-center rounded-xl px-2 text-[10px] font-medium text-amber-700 transition-colors hover:bg-amber-50 active:scale-95 whitespace-nowrap shrink-0 sm:h-10 sm:flex-row sm:gap-1.5 sm:px-2.5 sm:text-xs"
            >
              <StickyNote className="h-4 w-4" />
              <span className="mt-0.5 sm:mt-0">Sticky</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Upload images or PDF"
              title="Upload Images or PDF"
              className="flex h-11 min-h-[40px] min-w-[46px] flex-col items-center justify-center rounded-xl px-2 text-[10px] font-medium text-slate-700 transition-colors hover:bg-slate-100 active:scale-95 whitespace-nowrap shrink-0 sm:h-10 sm:flex-row sm:gap-1.5 sm:px-2.5 sm:text-xs"
            >
              <ImagePlus className="h-4 w-4" />
              <span className="mt-0.5 sm:mt-0">Upload</span>
            </button>

            <button
              type="button"
              onClick={onUndo}
              aria-label="Undo last action"
              title="Undo"
              className="flex h-11 min-h-[40px] min-w-[46px] flex-col items-center justify-center rounded-xl px-2 text-[10px] font-medium text-slate-700 transition-colors hover:bg-slate-100 active:scale-95 whitespace-nowrap shrink-0 sm:h-10 sm:flex-row sm:gap-1.5 sm:px-2.5 sm:text-xs"
            >
              <Undo2 className="h-4 w-4" />
              <span className="mt-0.5 sm:mt-0">Undo</span>
            </button>
          </div>

          <div
            className="mx-0.5 h-6 w-px shrink-0 bg-slate-200"
            aria-hidden="true"
          />

          {/* Inline Zoom Controls (- / Reset / +) */}
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              onClick={onZoomOut}
              aria-label="Zoom out"
              title="Zoom out"
              className="flex h-11 w-10 min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-slate-100 active:scale-95 sm:h-10"
            >
              <ZoomOut className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={onResetView}
              aria-label="Reset zoom to 100%"
              title="Reset view (100%)"
              className="flex h-11 min-h-[40px] min-w-[56px] items-center justify-center gap-1 rounded-xl px-2 font-mono text-xs font-semibold text-slate-700 tabular-nums transition-colors hover:bg-slate-100 active:scale-95 whitespace-nowrap sm:h-10"
            >
              <span>{zoomPercent}%</span>
              <RotateCcw className="h-3 w-3 text-slate-400" />
            </button>

            <button
              type="button"
              onClick={onZoomIn}
              aria-label="Zoom in"
              title="Zoom in"
              className="flex h-11 w-10 min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-slate-700 transition-colors hover:bg-slate-100 active:scale-95 sm:h-10"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </footer>
  );
}
