import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import { Check, Trash2, X } from 'lucide-react';
import {
  INK_COLORS,
  type BackgroundStyle,
  type BoardPage,
  type CameraState,
  type LaserPointPacket,
  type MediaObject,
  type Point,
  type ShapeObject,
  type ShapeType,
  type StrokeObject,
  type TextObject,
  type ToolType,
} from '../types/whiteboard';
import { uid } from '../utils/mediaProcessor';

export interface WhiteboardCanvasHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  resetView: () => void;
  centerOnMedia: (media: MediaObject) => void;
  exportPng: (fileName?: string) => void;
  getViewportCenterWorld: () => Point;
  pushRemoteLaserPoint: (packet: LaserPointPacket) => void;
}

interface WhiteboardCanvasProps {
  activePage: BoardPage;
  activeTool: ToolType;
  inkColor: string;
  penSize: number;
  highlighterSize: number;
  shapeSize: number;
  eraserSize: number;
  myUserId: string;
  selectedMediaId: string | null;
  selectedShapeId: string | null;
  onSelectMedia: (mediaId: string | null) => void;
  onSelectShapeItem: (shapeId: string | null) => void;
  onCommitStroke: (
    boardId: string,
    stroke: StrokeObject,
    recordUndo: boolean
  ) => void;
  onCommitShape: (
    boardId: string,
    shape: ShapeObject,
    recordUndo: boolean
  ) => void;
  onRemoveShape: (boardId: string, shapeId: string) => void;
  onCommitText: (
    boardId: string,
    textObj: TextObject,
    recordUndo: boolean
  ) => void;
  onRemoveText: (boardId: string, textId: string) => void;
  onTransformMedia: (
    boardId: string,
    mediaId: string,
    x: number,
    y: number,
    width: number,
    height: number
  ) => void;
  onLaserPoint: (packet: LaserPointPacket) => void;
  onScaleChange?: (scale: number) => void;
}

type HandleCorner = 'nw' | 'ne' | 'sw' | 'se';

interface TextDraft {
  id: string | null;
  worldX: number;
  worldY: number;
  screenX: number;
  screenY: number;
  value: string;
  color: string;
  fontSize: number;
}

interface LaserTrailPoint {
  x: number;
  y: number;
  time: number;
  trailId: string;
}

interface LaserTrailEntry {
  boardId: string;
  color: string;
  points: LaserTrailPoint[];
}

const MIN_SCALE = 0.1;
const MAX_SCALE = 8.0;
const MIN_MEDIA_SIZE = 80;
const LASER_TTL_MS = 2000;

function isShapeTool(tool: ToolType): tool is ShapeType {
  return (
    tool === 'line' ||
    tool === 'arrow' ||
    tool === 'rect' ||
    tool === 'ellipse'
  );
}

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function distPointToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq, 0, 1);
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function getShapeBounds(shape: ShapeObject): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
} {
  let minX = Math.min(shape.x1, shape.x2);
  let maxX = Math.max(shape.x1, shape.x2);
  let minY = Math.min(shape.y1, shape.y2);
  let maxY = Math.max(shape.y1, shape.y2);

  if (shape.type === 'arrow') {
    const angle = Math.atan2(shape.y2 - shape.y1, shape.x2 - shape.x1);
    const headLen = Math.max(12, shape.strokeWidth * 3.6);
    const spread = Math.PI / 6;
    const w1x = shape.x2 - headLen * Math.cos(angle - spread);
    const w1y = shape.y2 - headLen * Math.sin(angle - spread);
    const w2x = shape.x2 - headLen * Math.cos(angle + spread);
    const w2y = shape.y2 - headLen * Math.sin(angle + spread);
    minX = Math.min(minX, w1x, w2x);
    maxX = Math.max(maxX, w1x, w2x);
    minY = Math.min(minY, w1y, w2y);
    maxY = Math.max(maxY, w1y, w2y);
  }

  return { minX, minY, maxX, maxY };
}

function hitTestShape(
  pt: Point,
  shape: ShapeObject,
  scale: number,
  allowInterior: boolean,
  extraRadius = 0
): boolean {
  const baseTolerance = Math.max(shape.strokeWidth / 2, 14 / scale);
  const tolerance = baseTolerance + extraRadius;
  const { type, x1, y1, x2, y2, strokeWidth } = shape;

  if (type === 'line') {
    return distPointToSegment(pt, { x: x1, y: y1 }, { x: x2, y: y2 }) <= tolerance;
  }

  if (type === 'arrow') {
    if (distPointToSegment(pt, { x: x1, y: y1 }, { x: x2, y: y2 }) <= tolerance) {
      return true;
    }
    const angle = Math.atan2(y2 - y1, x2 - x1);
    const headLen = Math.max(12, strokeWidth * 3.6);
    const spread = Math.PI / 6;
    const tip = { x: x2, y: y2 };
    const wing1 = {
      x: x2 - headLen * Math.cos(angle - spread),
      y: y2 - headLen * Math.sin(angle - spread),
    };
    const wing2 = {
      x: x2 - headLen * Math.cos(angle + spread),
      y: y2 - headLen * Math.sin(angle + spread),
    };
    return (
      distPointToSegment(pt, tip, wing1) <= tolerance ||
      distPointToSegment(pt, tip, wing2) <= tolerance
    );
  }

  if (type === 'rect') {
    const minX = Math.min(x1, x2);
    const maxX = Math.max(x1, x2);
    const minY = Math.min(y1, y2);
    const maxY = Math.max(y1, y2);

    if (
      allowInterior &&
      pt.x >= minX - tolerance &&
      pt.x <= maxX + tolerance &&
      pt.y >= minY - tolerance &&
      pt.y <= maxY + tolerance
    ) {
      return true;
    }

    const dTop = distPointToSegment(pt, { x: minX, y: minY }, { x: maxX, y: minY });
    const dBottom = distPointToSegment(pt, { x: minX, y: maxY }, { x: maxX, y: maxY });
    const dLeft = distPointToSegment(pt, { x: minX, y: minY }, { x: minX, y: maxY });
    const dRight = distPointToSegment(pt, { x: maxX, y: minY }, { x: maxX, y: maxY });
    return Math.min(dTop, dBottom, dLeft, dRight) <= tolerance;
  }

  if (type === 'ellipse') {
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2;
    const rx = Math.max(1, Math.abs(x2 - x1) / 2);
    const ry = Math.max(1, Math.abs(y2 - y1) / 2);
    const u = (pt.x - cx) / rx;
    const v = (pt.y - cy) / ry;
    const normSq = u * u + v * v;

    if (allowInterior && normSq <= 1) {
      return true;
    }

    if (normSq < 0.0025) {
      return Math.min(rx, ry) <= tolerance;
    }

    const gradMag = 2 * Math.hypot(u / rx, v / ry);
    if (gradMag === 0) return false;
    const borderDist = Math.abs(normSq - 1) / gradMag;
    return borderDist <= tolerance;
  }

  return false;
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  style: BackgroundStyle,
  cam: CameraState,
  width: number,
  height: number
): void {
  const isBlackboard = style === 'blackboard';
  ctx.fillStyle = isBlackboard ? '#14261E' : '#FFFFFF';
  ctx.fillRect(0, 0, width, height);

  if (style === 'blank') {
    return;
  }

  const baseSpacing = 36;
  const screenSpacing = baseSpacing * cam.scale;
  const step =
    screenSpacing < 14
      ? baseSpacing * 4
      : screenSpacing < 22
        ? baseSpacing * 2
        : screenSpacing > 140
          ? baseSpacing / 2
          : baseSpacing;

  const worldLeft = -cam.offsetX / cam.scale;
  const worldTop = -cam.offsetY / cam.scale;
  const worldRight = (width - cam.offsetX) / cam.scale;
  const worldBottom = (height - cam.offsetY) / cam.scale;

  const startX = Math.floor(worldLeft / step) * step;
  const startY = Math.floor(worldTop / step) * step;

  if (style === 'blackboard') {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    const dotRadius = clamp(1.1 / Math.sqrt(cam.scale), 0.75, 1.6);
    for (let wx = startX; wx <= worldRight; wx += step) {
      const sx = wx * cam.scale + cam.offsetX;
      for (let wy = startY; wy <= worldBottom; wy += step) {
        const sy = wy * cam.scale + cam.offsetY;
        ctx.fillRect(
          sx - dotRadius,
          sy - dotRadius,
          dotRadius * 2,
          dotRadius * 2
        );
      }
    }
    return;
  }

  if (style === 'ruled') {
    ctx.save();
    ctx.strokeStyle = '#DBEAFE';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let wy = startY; wy <= worldBottom; wy += step) {
      const sy = Math.round(wy * cam.scale + cam.offsetY) + 0.5;
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
    }
    ctx.stroke();
    ctx.restore();
    return;
  }

  if (style === 'grid') {
    const majorEvery = step * 5;
    ctx.save();

    // Minor grid
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let wx = startX; wx <= worldRight; wx += step) {
      const sx = Math.round(wx * cam.scale + cam.offsetX) + 0.5;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
    }
    for (let wy = startY; wy <= worldBottom; wy += step) {
      const sy = Math.round(wy * cam.scale + cam.offsetY) + 0.5;
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
    }
    ctx.stroke();

    // Major grid
    const majorStartX = Math.floor(worldLeft / majorEvery) * majorEvery;
    const majorStartY = Math.floor(worldTop / majorEvery) * majorEvery;
    ctx.strokeStyle = '#CBD5E1';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let wx = majorStartX; wx <= worldRight; wx += majorEvery) {
      const sx = Math.round(wx * cam.scale + cam.offsetX) + 0.5;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
    }
    for (let wy = majorStartY; wy <= worldBottom; wy += majorEvery) {
      const sy = Math.round(wy * cam.scale + cam.offsetY) + 0.5;
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
    }
    ctx.stroke();
    ctx.restore();
  }
}

function drawSmoothStroke(
  ctx: CanvasRenderingContext2D,
  stroke: StrokeObject
): void {
  const pts = stroke.points;
  if (pts.length === 0) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = stroke.size;

  if (stroke.isEraser) {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.globalAlpha = 1;
    ctx.strokeStyle = 'rgba(0,0,0,1)';
    ctx.fillStyle = 'rgba(0,0,0,1)';
  } else {
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = stroke.isHighlighter ? 0.35 : 1;
    ctx.strokeStyle = stroke.color;
    ctx.fillStyle = stroke.color;
  }

  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, ctx.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);

  for (let i = 1; i < pts.length - 1; i++) {
    const midX = (pts[i].x + pts[i + 1].x) / 2;
    const midY = (pts[i].y + pts[i + 1].y) / 2;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
  }

  const last = pts[pts.length - 1];
  ctx.lineTo(last.x, last.y);
  ctx.stroke();
  ctx.restore();
}

function drawShape(ctx: CanvasRenderingContext2D, shape: ShapeObject): void {
  const { type, x1, y1, x2, y2, color, strokeWidth } = shape;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = strokeWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (type === 'line') {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  } else if (type === 'arrow') {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    const angle = Math.atan2(y2 - y1, x2 - x1);
    const headLen = Math.max(12, strokeWidth * 3.6);
    const spread = Math.PI / 6;

    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(
      x2 - headLen * Math.cos(angle - spread),
      y2 - headLen * Math.sin(angle - spread)
    );
    ctx.moveTo(x2, y2);
    ctx.lineTo(
      x2 - headLen * Math.cos(angle + spread),
      y2 - headLen * Math.sin(angle + spread)
    );
    ctx.stroke();
  } else if (type === 'rect') {
    const rx = Math.min(x1, x2);
    const ry = Math.min(y1, y2);
    const rw = Math.abs(x2 - x1);
    const rh = Math.abs(y2 - y1);
    ctx.strokeRect(rx, ry, rw, rh);
  } else if (type === 'ellipse') {
    const cx = (x1 + x2) / 2;
    const cy = (y1 + y2) / 2;
    const rx = Math.max(1, Math.abs(x2 - x1) / 2);
    const ry = Math.max(1, Math.abs(y2 - y1) / 2);
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.restore();
}

function drawTextObjects(
  ctx: CanvasRenderingContext2D,
  texts: TextObject[],
  highlightBoxes: boolean
): void {
  for (const item of texts) {
    if (!item.text.trim()) continue;
    ctx.save();
    const fontSize = item.fontSize || 20;
    ctx.font = `500 ${fontSize}px "DM Sans", system-ui, sans-serif`;
    ctx.textBaseline = 'top';

    const lines = item.text.split('\n');
    const lineHeight = fontSize * 1.28;

    if (highlightBoxes) {
      let maxW = 40;
      for (const line of lines) {
        maxW = Math.max(maxW, ctx.measureText(line).width);
      }
      const totalH = lines.length * lineHeight;
      ctx.fillStyle = 'rgba(37, 99, 235, 0.06)';
      ctx.strokeStyle = 'rgba(37, 99, 235, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.roundRect(item.x - 6, item.y - 4, maxW + 12, totalH + 8, 6);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.fillStyle = item.color;
    lines.forEach((line, idx) => {
      ctx.fillText(line, item.x, item.y + idx * lineHeight);
    });
    ctx.restore();
  }
}

export const WhiteboardCanvas = forwardRef<
  WhiteboardCanvasHandle,
  WhiteboardCanvasProps
>(function WhiteboardCanvas(
  {
    activePage,
    activeTool,
    inkColor,
    penSize,
    highlighterSize,
    shapeSize,
    eraserSize,
    myUserId,
    selectedMediaId,
    selectedShapeId,
    onSelectMedia,
    onSelectShapeItem,
    onCommitStroke,
    onCommitShape,
    onRemoveShape,
    onCommitText,
    onRemoveText,
    onTransformMedia,
    onLaserPoint,
    onScaleChange,
  },
  ref
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const committedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const inkCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const activePageRef = useRef<BoardPage>(activePage);
  const activeToolRef = useRef<ToolType>(activeTool);
  const inkColorRef = useRef<string>(inkColor);
  const penSizeRef = useRef<number>(penSize);
  const highlighterSizeRef = useRef<number>(highlighterSize);
  const shapeSizeRef = useRef<number>(shapeSize);
  const eraserSizeRef = useRef<number>(eraserSize);
  const selectedMediaIdRef = useRef<string | null>(selectedMediaId);
  const selectedShapeIdRef = useRef<string | null>(selectedShapeId);
  const onSelectMediaRef = useRef(onSelectMedia);
  const onSelectShapeItemRef = useRef(onSelectShapeItem);
  const onRemoveShapeRef = useRef(onRemoveShape);
  const onLaserPointRef = useRef(onLaserPoint);
  const onScaleChangeRef = useRef(onScaleChange);

  activePageRef.current = activePage;
  activeToolRef.current = activeTool;
  inkColorRef.current = inkColor;
  penSizeRef.current = penSize;
  highlighterSizeRef.current = highlighterSize;
  shapeSizeRef.current = shapeSize;
  eraserSizeRef.current = eraserSize;
  selectedMediaIdRef.current = selectedMediaId;
  selectedShapeIdRef.current = selectedShapeId;
  onSelectMediaRef.current = onSelectMedia;
  onSelectShapeItemRef.current = onSelectShapeItem;
  onRemoveShapeRef.current = onRemoveShape;
  onLaserPointRef.current = onLaserPoint;
  onScaleChangeRef.current = onScaleChange;

  const cameraRef = useRef<CameraState>({ scale: 1, offsetX: 0, offsetY: 0 });
  const cameraInitializedRef = useRef(false);
  const viewportSizeRef = useRef({ width: 0, height: 0 });

  // Persistent map of decoded background image/PDF Data URLs keyed by media id
  const mediaImagesRef = useRef<
    Map<string, { src: string; img: HTMLImageElement; loaded: boolean }>
  >(new Map());

  const activePointersRef = useRef<Map<number, Point>>(new Map());
  const pinchStateRef = useRef<{
    dist: number;
    midX: number;
    midY: number;
  } | null>(null);

  const drawingStrokeRef = useRef<StrokeObject | null>(null);
  const drawingShapeRef = useRef<ShapeObject | null>(null);
  const eraserPointerWorldRef = useRef<Point | null>(null);
  const erasedShapeIdsRef = useRef<Set<string>>(new Set());
  const eraserStartWorldRef = useRef<Point | null>(null);
  const eraserGestureMovedRef = useRef(0);
  const lastStrokeEmitRef = useRef(0);
  const strokeStartedAtRef = useRef(0);

  // Laser pointer trails (local + remote) rendered on Layer 2 and auto-faded in 2s
  const laserTrailsRef = useRef<Map<string, LaserTrailEntry>>(new Map());
  const activeLaserTrailIdRef = useRef<string | null>(null);
  const lastLaserEmitRef = useRef(0);

  const panStartRef = useRef<{
    pointerX: number;
    pointerY: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  const mediaDragRef = useRef<{
    mode: 'move' | HandleCorner;
    mediaId: string;
    startWorldX: number;
    startWorldY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    aspect: number;
  } | null>(null);
  const localMediaPreviewRef = useRef<{
    id: string;
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const lastMediaEmitRef = useRef(0);

  const shapeDragRef = useRef<{
    shape: ShapeObject;
    startWorldX: number;
    startWorldY: number;
    moved: boolean;
  } | null>(null);
  const localShapePreviewRef = useRef<ShapeObject | null>(null);
  const lastShapeMoveEmitRef = useRef(0);

  const committedRafRef = useRef<number | null>(null);
  const previewRafRef = useRef<number | null>(null);

  const [textDraft, setTextDraft] = useState<TextDraft | null>(null);
  const textInputRef = useRef<HTMLTextAreaElement | null>(null);

  // Layer 1 renderer
  const renderCommittedNow = useCallback(() => {
    const canvas = committedCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const { width, height } = viewportSizeRef.current;
    if (width === 0 || height === 0) return;

    if (!inkCanvasRef.current) {
      inkCanvasRef.current = document.createElement('canvas');
    }
    const inkCanvas = inkCanvasRef.current;
    if (inkCanvas.width !== canvas.width || inkCanvas.height !== canvas.height) {
      inkCanvas.width = canvas.width;
      inkCanvas.height = canvas.height;
    }
    const inkCtx = inkCanvas.getContext('2d');
    if (!inkCtx) return;

    const cam = cameraRef.current;
    const page = activePageRef.current;
    const tool = activeToolRef.current;

    // 1. Background (Blank / Ruled / Grid / Dark Blackboard)
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawBackground(ctx, page.backgroundStyle, cam, width, height);

    // 2. Media Layer (underneath strokes & shapes)
    ctx.translate(cam.offsetX, cam.offsetY);
    ctx.scale(cam.scale, cam.scale);

    const getEffectiveMedia = (item: MediaObject): MediaObject =>
      localMediaPreviewRef.current?.id === item.id
        ? {
            ...item,
            x: localMediaPreviewRef.current.x,
            y: localMediaPreviewRef.current.y,
            width: localMediaPreviewRef.current.width,
            height: localMediaPreviewRef.current.height,
          }
        : item;

    for (const rawItem of page.mediaItems) {
      const effectiveMedia = getEffectiveMedia(rawItem);
      const cached = mediaImagesRef.current.get(effectiveMedia.id);
      if (!cached || !cached.loaded) continue;

      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.14)';
      ctx.shadowBlur = 18 / cam.scale;
      ctx.shadowOffsetY = 4 / cam.scale;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(
        effectiveMedia.x,
        effectiveMedia.y,
        effectiveMedia.width,
        effectiveMedia.height
      );
      ctx.restore();

      ctx.drawImage(
        cached.img,
        effectiveMedia.x,
        effectiveMedia.y,
        effectiveMedia.width,
        effectiveMedia.height
      );

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
      ctx.lineWidth = 1 / cam.scale;
      ctx.strokeRect(
        effectiveMedia.x,
        effectiveMedia.y,
        effectiveMedia.width,
        effectiveMedia.height
      );
    }
    ctx.restore();

    // 3. Isolated Offscreen Ink Layer (committed strokes + highlighter + active eraser)
    inkCtx.save();
    inkCtx.setTransform(1, 0, 0, 1, 0, 0);
    inkCtx.clearRect(0, 0, inkCanvas.width, inkCanvas.height);
    inkCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    inkCtx.translate(cam.offsetX, cam.offsetY);
    inkCtx.scale(cam.scale, cam.scale);

    const liveStroke = drawingStrokeRef.current;
    const liveId = liveStroke?.id;
    for (const stroke of page.strokes) {
      if (stroke.id === liveId) continue;
      drawSmoothStroke(inkCtx, stroke);
    }
    if (liveStroke && liveStroke.isEraser) {
      drawSmoothStroke(inkCtx, liveStroke);
    }
    inkCtx.restore();

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(inkCanvas, 0, 0);
    ctx.restore();

    // 4. Committed Shapes, Text Objects, and Move Media Handles
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.translate(cam.offsetX, cam.offsetY);
    ctx.scale(cam.scale, cam.scale);

    for (const rawShape of page.shapes) {
      const effectiveShape =
        localShapePreviewRef.current?.id === rawShape.id
          ? localShapePreviewRef.current
          : rawShape;
      drawShape(ctx, effectiveShape);
    }

    drawTextObjects(ctx, page.textItems, tool === 'text');

    if (
      tool === 'moveMedia' &&
      !selectedShapeIdRef.current &&
      page.mediaItems.length > 0
    ) {
      const targetRaw =
        page.mediaItems.find((m) => m.id === selectedMediaIdRef.current) ||
        page.mediaItems[page.mediaItems.length - 1];

      if (targetRaw) {
        const effectiveSelected = getEffectiveMedia(targetRaw);
        const { x, y, width: mw, height: mh } = effectiveSelected;
        ctx.strokeStyle = '#2563EB';
        ctx.lineWidth = 2 / cam.scale;
        ctx.setLineDash([7 / cam.scale, 5 / cam.scale]);
        ctx.strokeRect(x, y, mw, mh);
        ctx.setLineDash([]);

        const handleSize = 14 / cam.scale;
        const corners: Point[] = [
          { x, y },
          { x: x + mw, y },
          { x, y: y + mh },
          { x: x + mw, y: y + mh },
        ];
        for (const c of corners) {
          ctx.fillStyle = '#FFFFFF';
          ctx.strokeStyle = '#2563EB';
          ctx.lineWidth = 2.5 / cam.scale;
          ctx.beginPath();
          ctx.roundRect(
            c.x - handleSize / 2,
            c.y - handleSize / 2,
            handleSize,
            handleSize,
            3 / cam.scale
          );
          ctx.fill();
          ctx.stroke();
        }
      }
    }

    ctx.restore();
  }, []);

  const requestCommittedRender = useCallback(() => {
    if (committedRafRef.current !== null) return;
    committedRafRef.current = window.requestAnimationFrame(() => {
      committedRafRef.current = null;
      renderCommittedNow();
    });
  }, [renderCommittedNow]);

  // Layer 2 renderer: active stroke, active shape, eraser ring, and fading laser trails
  const renderPreviewNow = useCallback(() => {
    const previewCanvas = previewCanvasRef.current;
    if (!previewCanvas) return;
    const ctx = previewCanvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const cam = cameraRef.current;
    const currentBoardId = activePageRef.current.id;

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, previewCanvas.width, previewCanvas.height);

    const liveStroke = drawingStrokeRef.current;
    const liveShape = drawingShapeRef.current;
    const eraserPt = eraserPointerWorldRef.current;

    if (liveStroke && !liveStroke.isEraser) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.translate(cam.offsetX, cam.offsetY);
      ctx.scale(cam.scale, cam.scale);
      drawSmoothStroke(ctx, liveStroke);
    } else if (liveShape) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.translate(cam.offsetX, cam.offsetY);
      ctx.scale(cam.scale, cam.scale);
      drawShape(ctx, liveShape);
    } else if (eraserPt && activeToolRef.current === 'eraser') {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.translate(cam.offsetX, cam.offsetY);
      ctx.scale(cam.scale, cam.scale);
      ctx.beginPath();
      ctx.arc(eraserPt.x, eraserPt.y, eraserSizeRef.current / 2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.6)';
      ctx.lineWidth = 1.5 / cam.scale;
      ctx.stroke();
    }

    // Selected Shape Dashed Highlight Box on Layer 2
    if (activeToolRef.current === 'moveMedia' && selectedShapeIdRef.current) {
      const targetRaw = activePageRef.current.shapes.find(
        (s) => s.id === selectedShapeIdRef.current
      );
      if (targetRaw) {
        const selectedShape =
          localShapePreviewRef.current?.id === targetRaw.id
            ? localShapePreviewRef.current
            : targetRaw;
        const bounds = getShapeBounds(selectedShape);
        const pad = selectedShape.strokeWidth / 2 + 8 / cam.scale;
        const bx = bounds.minX - pad;
        const by = bounds.minY - pad;
        const bw = bounds.maxX - bounds.minX + pad * 2;
        const bh = bounds.maxY - bounds.minY + pad * 2;

        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.translate(cam.offsetX, cam.offsetY);
        ctx.scale(cam.scale, cam.scale);

        ctx.fillStyle = 'rgba(37, 99, 235, 0.06)';
        ctx.fillRect(bx, by, bw, bh);

        ctx.strokeStyle = '#2563EB';
        ctx.lineWidth = 2 / cam.scale;
        ctx.setLineDash([7 / cam.scale, 5 / cam.scale]);
        ctx.strokeRect(bx, by, bw, bh);
        ctx.setLineDash([]);

        const dotSize = 9 / cam.scale;
        const corners: Point[] = [
          { x: bx, y: by },
          { x: bx + bw, y: by },
          { x: bx, y: by + bh },
          { x: bx + bw, y: by + bh },
        ];
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#2563EB';
        ctx.lineWidth = 2 / cam.scale;
        for (const c of corners) {
          ctx.beginPath();
          ctx.roundRect(
            c.x - dotSize / 2,
            c.y - dotSize / 2,
            dotSize,
            dotSize,
            2.5 / cam.scale
          );
          ctx.fill();
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Fading Laser Pointer Trails (auto-expired after LASER_TTL_MS)
    const now = Date.now();
    let hasActiveLasers = false;

    if (laserTrailsRef.current.size > 0) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.translate(cam.offsetX, cam.offsetY);
      ctx.scale(cam.scale, cam.scale);

      for (const [uidKey, entry] of laserTrailsRef.current.entries()) {
        entry.points = entry.points.filter((p) => now - p.time < LASER_TTL_MS);
        if (entry.points.length === 0) {
          laserTrailsRef.current.delete(uidKey);
          continue;
        }
        hasActiveLasers = true;

        if (entry.boardId !== currentBoardId) continue;

        const pts = entry.points;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';

        for (let i = 1; i < pts.length; i++) {
          const prev = pts[i - 1];
          const curr = pts[i];
          if (prev.trailId !== curr.trailId) continue;
          const age = now - curr.time;
          const alpha = clamp(1 - age / LASER_TTL_MS, 0, 1);
          if (alpha <= 0) continue;

          // Outer glow
          ctx.strokeStyle = entry.color;
          ctx.globalAlpha = alpha * 0.4;
          ctx.lineWidth = 10 / cam.scale;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(curr.x, curr.y);
          ctx.stroke();

          // Bright core
          ctx.strokeStyle = '#FFFFFF';
          ctx.globalAlpha = alpha * 0.9;
          ctx.lineWidth = 3 / cam.scale;
          ctx.beginPath();
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(curr.x, curr.y);
          ctx.stroke();
        }

        // Tip dot at newest point
        const newest = pts[pts.length - 1];
        const tipAlpha = clamp(1 - (now - newest.time) / LASER_TTL_MS, 0, 1);
        if (tipAlpha > 0) {
          ctx.globalAlpha = tipAlpha * 0.35;
          ctx.fillStyle = entry.color;
          ctx.beginPath();
          ctx.arc(newest.x, newest.y, 12 / cam.scale, 0, Math.PI * 2);
          ctx.fill();

          ctx.globalAlpha = tipAlpha;
          ctx.fillStyle = entry.color;
          ctx.beginPath();
          ctx.arc(newest.x, newest.y, 5 / cam.scale, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#FFFFFF';
          ctx.beginPath();
          ctx.arc(newest.x, newest.y, 2 / cam.scale, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();
      }
    }

    ctx.restore();

    if (hasActiveLasers && previewRafRef.current === null) {
      previewRafRef.current = window.requestAnimationFrame(() => {
        previewRafRef.current = null;
        renderPreviewNow();
      });
    }
  }, []);

  const requestPreviewRender = useCallback(() => {
    if (previewRafRef.current !== null) return;
    previewRafRef.current = window.requestAnimationFrame(() => {
      previewRafRef.current = null;
      renderPreviewNow();
    });
  }, [renderPreviewNow]);

  // Cache decoded background image/PDF Data URLs into persistent HTMLImageElement map
  useEffect(() => {
    const cache = mediaImagesRef.current;
    const activeIds = new Set(activePage.mediaItems.map((m) => m.id));

    for (const existingId of cache.keys()) {
      if (!activeIds.has(existingId)) {
        cache.delete(existingId);
      }
    }

    if (
      localMediaPreviewRef.current &&
      !activeIds.has(localMediaPreviewRef.current.id)
    ) {
      localMediaPreviewRef.current = null;
    }

    for (const item of activePage.mediaItems) {
      const existing = cache.get(item.id);
      if (existing && existing.src === item.src) {
        continue;
      }

      const img = new Image();
      const record = {
        src: item.src,
        img,
        loaded: false,
      };
      cache.set(item.id, record);
      img.onload = () => {
        if (cache.get(item.id) === record) {
          record.loaded = true;
          requestCommittedRender();
        }
      };
      img.src = item.src;
    }

    requestCommittedRender();
  }, [activePage.mediaItems, requestCommittedRender]);

  // Dismiss open text draft cleanly when switching pages
  useEffect(() => {
    setTextDraft(null);
  }, [activePage.id]);

  // Redraw Layer 1 & Layer 2 when committed page state, selection, or tool changes
  useEffect(() => {
    requestCommittedRender();
    requestPreviewRender();
  }, [
    activePage,
    activeTool,
    selectedMediaId,
    selectedShapeId,
    requestCommittedRender,
    requestPreviewRender,
  ]);

  // ResizeObserver runs once on mount; ONLY resizes canvases when pixel dimensions change
  useEffect(() => {
    const container = containerRef.current;
    const committedCanvas = committedCanvasRef.current;
    const previewCanvas = previewCanvasRef.current;
    if (!container || !committedCanvas || !previewCanvas) return;

    const updateSize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, Math.floor(rect.width));
      const height = Math.max(1, Math.floor(rect.height));
      const dpr = window.devicePixelRatio || 1;
      const targetW = Math.floor(width * dpr);
      const targetH = Math.floor(height * dpr);

      if (
        viewportSizeRef.current.width === width &&
        viewportSizeRef.current.height === height &&
        committedCanvas.width === targetW &&
        committedCanvas.height === targetH
      ) {
        return;
      }

      viewportSizeRef.current = { width, height };
      committedCanvas.width = targetW;
      committedCanvas.height = targetH;
      committedCanvas.style.width = `${width}px`;
      committedCanvas.style.height = `${height}px`;

      previewCanvas.width = targetW;
      previewCanvas.height = targetH;
      previewCanvas.style.width = `${width}px`;
      previewCanvas.style.height = `${height}px`;

      if (!cameraInitializedRef.current) {
        cameraInitializedRef.current = true;
        cameraRef.current = {
          scale: 1,
          offsetX: width / 2,
          offsetY: height / 2,
        };
        onScaleChangeRef.current?.(1);
      }

      renderCommittedNow();
      renderPreviewNow();
    };

    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(container);
    return () => observer.disconnect();
  }, [renderCommittedNow, renderPreviewNow]);

  const setZoomAroundPoint = useCallback(
    (nextScaleRaw: number, screenX: number, screenY: number) => {
      const prev = cameraRef.current;
      const nextScale = clamp(nextScaleRaw, MIN_SCALE, MAX_SCALE);
      const worldX = (screenX - prev.offsetX) / prev.scale;
      const worldY = (screenY - prev.offsetY) / prev.scale;
      cameraRef.current = {
        scale: nextScale,
        offsetX: screenX - worldX * nextScale,
        offsetY: screenY - worldY * nextScale,
      };
      onScaleChangeRef.current?.(nextScale);
      requestCommittedRender();
      requestPreviewRender();
    },
    [requestCommittedRender, requestPreviewRender]
  );

  // Wheel zoom (desktop)
  useEffect(() => {
    const canvas = committedCanvasRef.current;
    if (!canvas) return;

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      setZoomAroundPoint(cameraRef.current.scale * factor, sx, sy);
    };

    canvas.addEventListener('wheel', handleWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', handleWheel);
  }, [setZoomAroundPoint]);

  useImperativeHandle(
    ref,
    () => ({
      zoomIn: () => {
        const { width, height } = viewportSizeRef.current;
        setZoomAroundPoint(
          cameraRef.current.scale * 1.25,
          width / 2,
          height / 2
        );
      },
      zoomOut: () => {
        const { width, height } = viewportSizeRef.current;
        setZoomAroundPoint(
          cameraRef.current.scale * 0.8,
          width / 2,
          height / 2
        );
      },
      resetView: () => {
        const { width, height } = viewportSizeRef.current;
        const items = activePageRef.current.mediaItems;
        const focusItem =
          items.find((m) => m.id === selectedMediaIdRef.current) ||
          items[items.length - 1];

        if (focusItem) {
          const centerX = focusItem.x + focusItem.width / 2;
          const centerY = focusItem.y + focusItem.height / 2;
          cameraRef.current = {
            scale: 1,
            offsetX: width / 2 - centerX,
            offsetY: height / 2 - centerY,
          };
        } else {
          cameraRef.current = {
            scale: 1,
            offsetX: width / 2,
            offsetY: height / 2,
          };
        }
        onScaleChangeRef.current?.(1);
        requestCommittedRender();
        requestPreviewRender();
      },
      centerOnMedia: (media: MediaObject) => {
        const { width, height } = viewportSizeRef.current;
        const pad = 40;
        const fitScale = clamp(
          Math.min(
            (width - pad * 2) / Math.max(1, media.width),
            (height - pad * 2) / Math.max(1, media.height),
            1.1
          ),
          MIN_SCALE,
          MAX_SCALE
        );
        const cx = media.x + media.width / 2;
        const cy = media.y + media.height / 2;
        cameraRef.current = {
          scale: fitScale,
          offsetX: width / 2 - cx * fitScale,
          offsetY: height / 2 - cy * fitScale,
        };
        onScaleChangeRef.current?.(fitScale);
        requestCommittedRender();
        requestPreviewRender();
      },
      getViewportCenterWorld: () => {
        const { width, height } = viewportSizeRef.current;
        const cam = cameraRef.current;
        return {
          x: (width / 2 - cam.offsetX) / cam.scale,
          y: (height / 2 - cam.offsetY) / cam.scale,
        };
      },
      pushRemoteLaserPoint: (packet: LaserPointPacket) => {
        const existing = laserTrailsRef.current.get(packet.userId);
        const pt: LaserTrailPoint = {
          x: packet.x,
          y: packet.y,
          time: Date.now(),
          trailId: packet.trailId,
        };
        if (existing) {
          existing.boardId = packet.boardId;
          existing.color = packet.color;
          existing.points.push(pt);
        } else {
          laserTrailsRef.current.set(packet.userId, {
            boardId: packet.boardId,
            color: packet.color,
            points: [pt],
          });
        }
        requestPreviewRender();
      },
      exportPng: (fileName = 'studyboard.png') => {
        const { width, height } = viewportSizeRef.current;
        if (!width || !height) return;

        const page = activePageRef.current;
        const exportScale = 2;
        const outCanvas = document.createElement('canvas');
        outCanvas.width = width * exportScale;
        outCanvas.height = height * exportScale;
        const ctx = outCanvas.getContext('2d');
        if (!ctx) return;

        const cam = cameraRef.current;
        ctx.scale(exportScale, exportScale);
        drawBackground(ctx, page.backgroundStyle, cam, width, height);

        // Media layer
        ctx.save();
        ctx.translate(cam.offsetX, cam.offsetY);
        ctx.scale(cam.scale, cam.scale);
        for (const item of page.mediaItems) {
          const cached = mediaImagesRef.current.get(item.id);
          if (cached?.loaded) {
            ctx.drawImage(cached.img, item.x, item.y, item.width, item.height);
          }
        }
        ctx.restore();

        // Isolated ink layer
        const tempInk = document.createElement('canvas');
        tempInk.width = outCanvas.width;
        tempInk.height = outCanvas.height;
        const inkCtx = tempInk.getContext('2d');
        if (inkCtx) {
          inkCtx.scale(exportScale, exportScale);
          inkCtx.translate(cam.offsetX, cam.offsetY);
          inkCtx.scale(cam.scale, cam.scale);
          for (const stroke of page.strokes) {
            drawSmoothStroke(inkCtx, stroke);
          }
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.drawImage(tempInk, 0, 0);
          ctx.restore();
        }

        // Shapes + Text layer
        ctx.save();
        ctx.translate(cam.offsetX, cam.offsetY);
        ctx.scale(cam.scale, cam.scale);
        for (const shape of page.shapes) {
          drawShape(ctx, shape);
        }
        drawTextObjects(ctx, page.textItems, false);
        ctx.restore();

        const dataUrl = outCanvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = dataUrl;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      },
    }),
    [requestCommittedRender, requestPreviewRender, setZoomAroundPoint]
  );

  const screenToWorld = (sx: number, sy: number): Point => {
    const cam = cameraRef.current;
    return {
      x: (sx - cam.offsetX) / cam.scale,
      y: (sy - cam.offsetY) / cam.scale,
    };
  };

  const getLocalCoords = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const hitTestCornerHandle = (
    worldPt: Point,
    media: MediaObject
  ): HandleCorner | null => {
    const hitRadius = 24 / cameraRef.current.scale;
    const corners: Array<{ key: HandleCorner; x: number; y: number }> = [
      { key: 'nw', x: media.x, y: media.y },
      { key: 'ne', x: media.x + media.width, y: media.y },
      { key: 'sw', x: media.x, y: media.y + media.height },
      { key: 'se', x: media.x + media.width, y: media.y + media.height },
    ];
    for (const c of corners) {
      if (
        Math.abs(worldPt.x - c.x) <= hitRadius &&
        Math.abs(worldPt.y - c.y) <= hitRadius
      ) {
        return c.key;
      }
    }
    return null;
  };

  const hitTestText = (worldPt: Point): TextObject | null => {
    const canvas = committedCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    const texts = activePageRef.current.textItems;
    for (let i = texts.length - 1; i >= 0; i--) {
      const t = texts[i];
      const fontSize = t.fontSize || 20;
      const lines = t.text.split('\n');
      const lineHeight = fontSize * 1.28;
      let maxW = 60;
      if (ctx) {
        ctx.font = `500 ${fontSize}px "DM Sans", system-ui, sans-serif`;
        for (const line of lines) {
          maxW = Math.max(maxW, ctx.measureText(line).width);
        }
      }
      const totalH = lines.length * lineHeight;
      const pad = 14 / cameraRef.current.scale;
      if (
        worldPt.x >= t.x - pad &&
        worldPt.x <= t.x + maxW + pad &&
        worldPt.y >= t.y - pad &&
        worldPt.y <= t.y + totalH + pad
      ) {
        return t;
      }
    }
    return null;
  };

  const commitTextDraft = () => {
    if (!textDraft) return;
    const trimmed = textDraft.value.trim();
    const boardId = activePageRef.current.id;
    if (trimmed) {
      const existing = textDraft.id
        ? activePageRef.current.textItems.find((t) => t.id === textDraft.id)
        : null;
      const obj: TextObject = {
        id: textDraft.id || uid('txt'),
        userId: existing?.userId || myUserId,
        x: textDraft.worldX,
        y: textDraft.worldY,
        text: trimmed,
        color: textDraft.color,
        fontSize: textDraft.fontSize,
        createdAt: existing?.createdAt || Date.now(),
      };
      onCommitText(boardId, obj, !textDraft.id);
    }
    setTextDraft(null);
  };

  const deleteTextDraft = () => {
    if (textDraft?.id) {
      onRemoveText(activePageRef.current.id, textDraft.id);
    }
    setTextDraft(null);
  };

  const recordLocalLaser = (worldPt: Point, trailId: string, forceEmit = false) => {
    const boardId = activePageRef.current.id;
    const color = '#EF4444';
    const existing = laserTrailsRef.current.get(myUserId);
    const pt: LaserTrailPoint = {
      x: worldPt.x,
      y: worldPt.y,
      time: Date.now(),
      trailId,
    };
    if (existing) {
      existing.boardId = boardId;
      existing.color = color;
      existing.points.push(pt);
    } else {
      laserTrailsRef.current.set(myUserId, {
        boardId,
        color,
        points: [pt],
      });
    }
    requestPreviewRender();

    const now = Date.now();
    if (forceEmit || now - lastLaserEmitRef.current > 35) {
      lastLaserEmitRef.current = now;
      onLaserPointRef.current({
        boardId,
        userId: myUserId,
        color,
        x: worldPt.x,
        y: worldPt.y,
        trailId,
      });
    }
  };

  const eraseShapesAlongSegment = (fromPt: Point, toPt: Point) => {
    const shapes = activePageRef.current.shapes;
    if (shapes.length === 0) return;

    const scale = cameraRef.current.scale;
    const eraserRadius = eraserSizeRef.current / 2;
    const dist = Math.hypot(toPt.x - fromPt.x, toPt.y - fromPt.y);
    const stepSize = Math.max(3 / scale, eraserRadius * 0.5);
    const steps = Math.min(24, Math.max(1, Math.ceil(dist / stepSize)));

    const removedIds: string[] = [];

    for (let sIdx = 0; sIdx <= steps; sIdx++) {
      const t = steps === 0 ? 1 : sIdx / steps;
      const samplePt: Point = {
        x: fromPt.x + (toPt.x - fromPt.x) * t,
        y: fromPt.y + (toPt.y - fromPt.y) * t,
      };

      for (let i = shapes.length - 1; i >= 0; i--) {
        const shape = shapes[i];
        if (erasedShapeIdsRef.current.has(shape.id)) continue;
        if (hitTestShape(samplePt, shape, scale, false, eraserRadius)) {
          erasedShapeIdsRef.current.add(shape.id);
          removedIds.push(shape.id);
        }
      }
    }

    if (removedIds.length > 0) {
      const removedSet = new Set(removedIds);
      activePageRef.current = {
        ...activePageRef.current,
        shapes: activePageRef.current.shapes.filter((s) => !removedSet.has(s.id)),
      };
      if (
        selectedShapeIdRef.current &&
        removedSet.has(selectedShapeIdRef.current)
      ) {
        onSelectShapeItemRef.current(null);
      }
      requestCommittedRender();
      for (const shapeId of removedIds) {
        onRemoveShapeRef.current(activePageRef.current.id, shapeId);
      }
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();

    if (textDraft) {
      commitTextDraft();
    }

    const pt = getLocalCoords(e);
    activePointersRef.current.set(e.pointerId, pt);
    e.currentTarget.setPointerCapture(e.pointerId);

    // 2-finger pinch-to-zoom & pan takes priority
    if (activePointersRef.current.size === 2) {
      if (
        (drawingStrokeRef.current || drawingShapeRef.current) &&
        Date.now() - strokeStartedAtRef.current < 160
      ) {
        const wasEraser = drawingStrokeRef.current?.isEraser;
        drawingStrokeRef.current = null;
        drawingShapeRef.current = null;
        eraserPointerWorldRef.current = null;
        erasedShapeIdsRef.current.clear();
        eraserStartWorldRef.current = null;
        if (wasEraser) {
          requestCommittedRender();
        }
        requestPreviewRender();
      }
      activeLaserTrailIdRef.current = null;
      panStartRef.current = null;
      mediaDragRef.current = null;
      shapeDragRef.current = null;
      localShapePreviewRef.current = null;

      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStateRef.current = {
        dist: Math.max(1, dist),
        midX: (pts[0].x + pts[1].x) / 2,
        midY: (pts[0].y + pts[1].y) / 2,
      };
      return;
    }

    if (activePointersRef.current.size > 2) return;

    const tool = activeToolRef.current;

    if (e.button === 1 || tool === 'pan') {
      panStartRef.current = {
        pointerX: pt.x,
        pointerY: pt.y,
        offsetX: cameraRef.current.offsetX,
        offsetY: cameraRef.current.offsetY,
      };
      return;
    }

    const worldPt = screenToWorld(pt.x, pt.y);

    if (tool === 'laser') {
      const trailId = uid('lsr');
      activeLaserTrailIdRef.current = trailId;
      recordLocalLaser(worldPt, trailId, true);
      return;
    }

    if (tool === 'text') {
      const existing = hitTestText(worldPt);
      const { width, height } = viewportSizeRef.current;
      const clampedX = clamp(pt.x, 12, Math.max(12, width - 332));
      const clampedY = clamp(pt.y, 12, Math.max(12, height - 290));

      const defaultTextColor =
        activePageRef.current.backgroundStyle === 'blackboard' &&
        inkColorRef.current === '#0F172A'
          ? '#F8FAFC'
          : inkColorRef.current;

      if (existing) {
        setTextDraft({
          id: existing.id,
          worldX: existing.x,
          worldY: existing.y,
          screenX: clampedX,
          screenY: clampedY,
          value: existing.text,
          color: existing.color,
          fontSize: existing.fontSize || 20,
        });
      } else {
        setTextDraft({
          id: null,
          worldX: worldPt.x,
          worldY: worldPt.y,
          screenX: clampedX,
          screenY: clampedY,
          value: '',
          color: defaultTextColor,
          fontSize: 22,
        });
      }
      window.setTimeout(() => textInputRef.current?.focus(), 40);
      return;
    }

    if (tool === 'moveMedia') {
      const items = activePageRef.current.mediaItems;
      const shapes = activePageRef.current.shapes;
      const camScale = cameraRef.current.scale;

      // 1. Corner handles on currently selected media item (when no shape is focused)
      if (!selectedShapeIdRef.current && items.length > 0) {
        const currentSelected =
          items.find((m) => m.id === selectedMediaIdRef.current) ||
          items[items.length - 1];

        if (currentSelected) {
          const corner = hitTestCornerHandle(worldPt, currentSelected);
          if (corner) {
            onSelectMediaRef.current(currentSelected.id);
            mediaDragRef.current = {
              mode: corner,
              mediaId: currentSelected.id,
              startWorldX: worldPt.x,
              startWorldY: worldPt.y,
              origX: currentSelected.x,
              origY: currentSelected.y,
              origW: currentSelected.width,
              origH: currentSelected.height,
              aspect:
                currentSelected.width / Math.max(1, currentSelected.height),
            };
            return;
          }
        }
      }

      // 2. Shape border / stroke hit-test (shapes sit above media)
      for (let i = shapes.length - 1; i >= 0; i--) {
        const shape = shapes[i];
        if (hitTestShape(worldPt, shape, camScale, false)) {
          onSelectShapeItemRef.current(shape.id);
          shapeDragRef.current = {
            shape,
            startWorldX: worldPt.x,
            startWorldY: worldPt.y,
            moved: false,
          };
          requestCommittedRender();
          requestPreviewRender();
          return;
        }
      }

      // 3. Media items hit-test
      for (let i = items.length - 1; i >= 0; i--) {
        const item = items[i];
        const inside =
          worldPt.x >= item.x &&
          worldPt.x <= item.x + item.width &&
          worldPt.y >= item.y &&
          worldPt.y <= item.y + item.height;

        if (inside) {
          onSelectShapeItemRef.current(null);
          onSelectMediaRef.current(item.id);
          mediaDragRef.current = {
            mode: 'move',
            mediaId: item.id,
            startWorldX: worldPt.x,
            startWorldY: worldPt.y,
            origX: item.x,
            origY: item.y,
            origW: item.width,
            origH: item.height,
            aspect: item.width / Math.max(1, item.height),
          };
          return;
        }
      }

      // 4. Shape interior hit-test (for empty rectangles / circles on open canvas)
      for (let i = shapes.length - 1; i >= 0; i--) {
        const shape = shapes[i];
        if (hitTestShape(worldPt, shape, camScale, true)) {
          onSelectShapeItemRef.current(shape.id);
          shapeDragRef.current = {
            shape,
            startWorldX: worldPt.x,
            startWorldY: worldPt.y,
            moved: false,
          };
          requestCommittedRender();
          requestPreviewRender();
          return;
        }
      }

      // 5. Empty space: clear shape selection and pan camera
      if (selectedShapeIdRef.current) {
        onSelectShapeItemRef.current(null);
      }
      panStartRef.current = {
        pointerX: pt.x,
        pointerY: pt.y,
        offsetX: cameraRef.current.offsetX,
        offsetY: cameraRef.current.offsetY,
      };
      return;
    }

    if (isShapeTool(tool)) {
      const shape: ShapeObject = {
        id: uid('shp'),
        userId: myUserId,
        type: tool,
        x1: worldPt.x,
        y1: worldPt.y,
        x2: worldPt.x,
        y2: worldPt.y,
        color: inkColorRef.current,
        strokeWidth: shapeSizeRef.current,
        createdAt: Date.now(),
      };
      drawingShapeRef.current = shape;
      strokeStartedAtRef.current = Date.now();
      requestPreviewRender();
      return;
    }

    // Pen, Highlighter, or Eraser (stored strictly in refs; ZERO React setState)
    const isEraser = tool === 'eraser';
    const isHighlighter = tool === 'highlighter';
    const stroke: StrokeObject = {
      id: uid('str'),
      userId: myUserId,
      color: inkColorRef.current,
      size: isEraser
        ? eraserSizeRef.current
        : isHighlighter
          ? highlighterSizeRef.current
          : penSizeRef.current,
      points: [worldPt],
      isEraser,
      isHighlighter,
      createdAt: Date.now(),
    };
    drawingStrokeRef.current = stroke;
    strokeStartedAtRef.current = Date.now();
    lastStrokeEmitRef.current = Date.now();

    if (isEraser) {
      erasedShapeIdsRef.current.clear();
      eraserStartWorldRef.current = worldPt;
      eraserGestureMovedRef.current = 0;
      eraserPointerWorldRef.current = worldPt;
      eraseShapesAlongSegment(worldPt, worldPt);
      requestCommittedRender();
    }
    requestPreviewRender();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const pt = getLocalCoords(e);
    const worldPt = screenToWorld(pt.x, pt.y);

    if (!activePointersRef.current.has(e.pointerId)) {
      if (activeToolRef.current === 'eraser') {
        eraserPointerWorldRef.current = worldPt;
        requestPreviewRender();
      }
      return;
    }

    activePointersRef.current.set(e.pointerId, pt);

    if (activePointersRef.current.size === 2 && pinchStateRef.current) {
      const pts = Array.from(activePointersRef.current.values());
      const newDist = Math.max(
        1,
        Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y)
      );
      const newMidX = (pts[0].x + pts[1].x) / 2;
      const newMidY = (pts[0].y + pts[1].y) / 2;

      const prevPinch = pinchStateRef.current;
      const prevCam = cameraRef.current;
      const nextScale = clamp(
        prevCam.scale * (newDist / prevPinch.dist),
        MIN_SCALE,
        MAX_SCALE
      );

      const wx = (prevPinch.midX - prevCam.offsetX) / prevCam.scale;
      const wy = (prevPinch.midY - prevCam.offsetY) / prevCam.scale;

      cameraRef.current = {
        scale: nextScale,
        offsetX: newMidX - wx * nextScale,
        offsetY: newMidY - wy * nextScale,
      };

      pinchStateRef.current = {
        dist: newDist,
        midX: newMidX,
        midY: newMidY,
      };

      onScaleChangeRef.current?.(nextScale);
      requestCommittedRender();
      requestPreviewRender();
      return;
    }

    if (panStartRef.current) {
      const ps = panStartRef.current;
      cameraRef.current = {
        ...cameraRef.current,
        offsetX: ps.offsetX + (pt.x - ps.pointerX),
        offsetY: ps.offsetY + (pt.y - ps.pointerY),
      };
      requestCommittedRender();
      requestPreviewRender();
      return;
    }

    if (activeLaserTrailIdRef.current) {
      recordLocalLaser(worldPt, activeLaserTrailIdRef.current, false);
      return;
    }

    if (mediaDragRef.current) {
      const drag = mediaDragRef.current;
      const dx = worldPt.x - drag.startWorldX;
      const dy = worldPt.y - drag.startWorldY;

      let nx = drag.origX;
      let ny = drag.origY;
      let nw = drag.origW;
      let nh = drag.origH;

      if (drag.mode === 'move') {
        nx = drag.origX + dx;
        ny = drag.origY + dy;
      } else {
        if (drag.mode === 'se') {
          nw = Math.max(MIN_MEDIA_SIZE, drag.origW + dx);
          nh = nw / drag.aspect;
        } else if (drag.mode === 'sw') {
          nw = Math.max(MIN_MEDIA_SIZE, drag.origW - dx);
          nh = nw / drag.aspect;
          nx = drag.origX + (drag.origW - nw);
        } else if (drag.mode === 'ne') {
          nw = Math.max(MIN_MEDIA_SIZE, drag.origW + dx);
          nh = nw / drag.aspect;
          ny = drag.origY + (drag.origH - nh);
        } else if (drag.mode === 'nw') {
          nw = Math.max(MIN_MEDIA_SIZE, drag.origW - dx);
          nh = nw / drag.aspect;
          nx = drag.origX + (drag.origW - nw);
          ny = drag.origY + (drag.origH - nh);
        }
      }

      localMediaPreviewRef.current = {
        id: drag.mediaId,
        x: nx,
        y: ny,
        width: nw,
        height: nh,
      };
      requestCommittedRender();

      const now = Date.now();
      if (now - lastMediaEmitRef.current > 45) {
        lastMediaEmitRef.current = now;
        onTransformMedia(activePageRef.current.id, drag.mediaId, nx, ny, nw, nh);
      }
      return;
    }

    if (shapeDragRef.current) {
      const drag = shapeDragRef.current;
      const dx = worldPt.x - drag.startWorldX;
      const dy = worldPt.y - drag.startWorldY;

      if (!drag.moved && Math.hypot(dx, dy) * cameraRef.current.scale >= 3) {
        drag.moved = true;
      }

      if (drag.moved) {
        const movedShape: ShapeObject = {
          ...drag.shape,
          x1: drag.shape.x1 + dx,
          y1: drag.shape.y1 + dy,
          x2: drag.shape.x2 + dx,
          y2: drag.shape.y2 + dy,
        };
        localShapePreviewRef.current = movedShape;
        requestCommittedRender();
        requestPreviewRender();

        const now = Date.now();
        if (now - lastShapeMoveEmitRef.current > 45) {
          lastShapeMoveEmitRef.current = now;
          onCommitShape(activePageRef.current.id, movedShape, false);
        }
      }
      return;
    }

    if (drawingShapeRef.current) {
      drawingShapeRef.current = {
        ...drawingShapeRef.current,
        x2: worldPt.x,
        y2: worldPt.y,
      };
      requestPreviewRender();
      return;
    }

    if (drawingStrokeRef.current) {
      const pts = drawingStrokeRef.current.points;
      const last = pts[pts.length - 1];
      const dist = Math.hypot(worldPt.x - last.x, worldPt.y - last.y);
      if (dist >= 1.2 / cameraRef.current.scale) {
        pts.push(worldPt);

        if (drawingStrokeRef.current.isEraser) {
          if (eraserStartWorldRef.current) {
            const totalDisp = Math.hypot(
              worldPt.x - eraserStartWorldRef.current.x,
              worldPt.y - eraserStartWorldRef.current.y
            );
            eraserGestureMovedRef.current = Math.max(
              eraserGestureMovedRef.current,
              totalDisp
            );
          }
          eraserPointerWorldRef.current = worldPt;
          eraseShapesAlongSegment(last, worldPt);
          requestCommittedRender();
          requestPreviewRender();
        } else {
          requestPreviewRender();
        }

        const now = Date.now();
        if (now - lastStrokeEmitRef.current > 50) {
          lastStrokeEmitRef.current = now;
          onCommitStroke(
            activePageRef.current.id,
            { ...drawingStrokeRef.current, points: pts.slice() },
            false
          );
        }
      }
    }
  };

  const finishPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    activePointersRef.current.delete(e.pointerId);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (activePointersRef.current.size < 2) {
      pinchStateRef.current = null;
    }

    if (panStartRef.current && activePointersRef.current.size === 0) {
      panStartRef.current = null;
    }

    if (activeLaserTrailIdRef.current && activePointersRef.current.size === 0) {
      activeLaserTrailIdRef.current = null;
    }

    if (shapeDragRef.current) {
      const drag = shapeDragRef.current;
      const preview = localShapePreviewRef.current;
      shapeDragRef.current = null;
      localShapePreviewRef.current = null;
      if (drag.moved && preview) {
        activePageRef.current = {
          ...activePageRef.current,
          shapes: activePageRef.current.shapes.map((s) =>
            s.id === preview.id ? preview : s
          ),
        };
        renderCommittedNow();
        renderPreviewNow();
        onCommitShape(activePageRef.current.id, preview, false);
      }
    }

    if (mediaDragRef.current) {
      const drag = mediaDragRef.current;
      const preview = localMediaPreviewRef.current;
      mediaDragRef.current = null;
      localMediaPreviewRef.current = null;
      if (preview && preview.id === drag.mediaId) {
        onTransformMedia(
          activePageRef.current.id,
          drag.mediaId,
          Math.round(preview.x),
          Math.round(preview.y),
          Math.round(preview.width),
          Math.round(preview.height)
        );
      }
    }

    if (drawingShapeRef.current) {
      const finishedShape = { ...drawingShapeRef.current };
      drawingShapeRef.current = null;
      const dx = Math.abs(finishedShape.x2 - finishedShape.x1);
      const dy = Math.abs(finishedShape.y2 - finishedShape.y1);

      if (dx >= 2 || dy >= 2) {
        activePageRef.current = {
          ...activePageRef.current,
          shapes: [...activePageRef.current.shapes, finishedShape],
        };
        renderCommittedNow();
        renderPreviewNow();
        onCommitShape(activePageRef.current.id, finishedShape, true);
      } else {
        renderPreviewNow();
      }
    }

    if (drawingStrokeRef.current) {
      const finished: StrokeObject = {
        ...drawingStrokeRef.current,
        points: drawingStrokeRef.current.points.slice(),
      };
      drawingStrokeRef.current = null;
      if (e.pointerType !== 'mouse') {
        eraserPointerWorldRef.current = null;
      }

      const deletedShapesCount = erasedShapeIdsRef.current.size;
      const movedDist = eraserGestureMovedRef.current;
      erasedShapeIdsRef.current.clear();
      eraserStartWorldRef.current = null;
      eraserGestureMovedRef.current = 0;

      // If this was a single tap with the Eraser solely to delete a shape,
      // omit committing a tiny eraser dot so Undo restores the shape in 1 click.
      if (
        finished.isEraser &&
        deletedShapesCount > 0 &&
        movedDist < 6 / cameraRef.current.scale
      ) {
        renderCommittedNow();
        renderPreviewNow();
        return;
      }

      activePageRef.current = {
        ...activePageRef.current,
        strokes: [...activePageRef.current.strokes, finished],
      };
      renderCommittedNow();
      renderPreviewNow();

      onCommitStroke(activePageRef.current.id, finished, true);
    }
  };

  const handlePointerLeave = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && eraserPointerWorldRef.current) {
      eraserPointerWorldRef.current = null;
      requestPreviewRender();
    }
  };

  const cursorClass =
    activeTool === 'pan'
      ? 'cursor-grab active:cursor-grabbing'
      : activeTool === 'moveMedia'
        ? 'cursor-move'
        : activeTool === 'text'
          ? 'cursor-text'
          : activeTool === 'eraser'
            ? 'cursor-none'
            : 'cursor-crosshair';

  return (
    <div
      ref={containerRef}
      onContextMenu={(e) => e.preventDefault()}
      className="relative h-full w-full overflow-hidden bg-slate-50 select-none"
    >
      {/* Layer 1: Background, Media, Ink/Highlighter, Shapes, and Text */}
      <canvas
        ref={committedCanvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={finishPointer}
        onPointerLeave={handlePointerLeave}
        className={`block h-full w-full touch-none select-none ${cursorClass}`}
      />

      {/* Layer 2: Active Stroke / Shape Preview / Eraser Ring / Fading Laser Trails */}
      <canvas
        ref={previewCanvasRef}
        className="pointer-events-none absolute inset-0 block h-full w-full touch-none select-none"
      />

      {/* Mobile & Desktop Friendly Text Editor Overlay */}
      {textDraft && (
        <>
          <div
            className="absolute inset-0 z-40 bg-slate-900/15 sm:hidden"
            onClick={commitTextDraft}
            aria-hidden="true"
          />
          <div
            style={
              typeof window !== 'undefined' && window.innerWidth >= 640
                ? {
                    left: `${textDraft.screenX}px`,
                    top: `${textDraft.screenY}px`,
                  }
                : undefined
            }
            className="absolute inset-x-3 top-3 z-50 max-h-[calc(100%-1.5rem)] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xl sm:inset-x-auto sm:w-80"
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700">
                {textDraft.id ? 'Edit Text Note' : 'Add Text Note'}
              </span>
              <span className="font-mono text-xs text-slate-500 tabular-nums">
                {textDraft.fontSize} px
              </span>
            </div>

            <textarea
              ref={textInputRef}
              rows={2}
              value={textDraft.value}
              onChange={(e) =>
                setTextDraft((prev) =>
                  prev ? { ...prev, value: e.target.value } : null
                )
              }
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  commitTextDraft();
                } else if (e.key === 'Escape') {
                  setTextDraft(null);
                }
              }}
              placeholder="Type study note..."
              style={{
                color: textDraft.color,
                fontSize: `${clamp(textDraft.fontSize, 14, 24)}px`,
              }}
              className="w-full resize-none rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 font-medium placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none"
            />

            {/* Text Color Swatches */}
            <div className="mt-2.5 flex items-center justify-between gap-1 overflow-x-auto no-scrollbar">
              {INK_COLORS.map((c) => {
                const selected = textDraft.color === c.hex;
                return (
                  <button
                    key={c.hex}
                    type="button"
                    aria-label={`Text color ${c.name}`}
                    onClick={() =>
                      setTextDraft((prev) =>
                        prev ? { ...prev, color: c.hex } : null
                      )
                    }
                    className="flex h-10 w-8 min-h-[40px] shrink-0 items-center justify-center rounded-lg transition-transform active:scale-95"
                  >
                    <span
                      className={`block h-6 w-6 rounded-full border-2 ${
                        selected
                          ? 'scale-110 border-blue-600 ring-2 ring-blue-200'
                          : 'border-slate-200'
                      }`}
                      style={{ backgroundColor: c.hex }}
                    />
                  </button>
                );
              })}
            </div>

            {/* Text Font Size Slider */}
            <div className="mt-2 flex items-center gap-3">
              <label
                htmlFor="text-size-slider"
                className="shrink-0 text-xs font-medium text-slate-600"
              >
                Size
              </label>
              <input
                id="text-size-slider"
                type="range"
                min={14}
                max={48}
                step={2}
                value={textDraft.fontSize}
                onChange={(e) =>
                  setTextDraft((prev) =>
                    prev ? { ...prev, fontSize: Number(e.target.value) } : null
                  )
                }
                className="h-6 flex-1 cursor-pointer accent-blue-600"
              />
              <span className="w-10 text-right font-mono text-xs text-slate-600 tabular-nums">
                {textDraft.fontSize}px
              </span>
            </div>

            {/* Mobile-Friendly Action Buttons */}
            <div className="mt-3 flex items-center justify-between gap-2">
              <div>
                {textDraft.id && (
                  <button
                    type="button"
                    onClick={deleteTextDraft}
                    aria-label="Delete text note"
                    className="flex min-h-[40px] items-center gap-1 rounded-xl border border-red-200 bg-red-50 px-3 text-xs font-semibold text-red-700 hover:bg-red-100"
                  >
                    <Trash2 className="h-4 w-4" />
                    <span>Delete</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTextDraft(null)}
                  className="flex min-h-[40px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <X className="h-4 w-4" />
                  <span>Cancel</span>
                </button>
                <button
                  type="button"
                  onClick={commitTextDraft}
                  className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-600 px-4 text-xs font-semibold text-white shadow-xs hover:bg-blue-700 active:scale-[0.98]"
                >
                  <Check className="h-4 w-4" />
                  <span>Done</span>
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
});
