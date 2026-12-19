import type {
  BackgroundStyle,
  CameraState,
  ShapeObject,
  StrokeObject,
  TextObject,
} from '../types/whiteboard';

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function getShapeBounds(shape: ShapeObject): {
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

export function drawBackground(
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

export function drawSmoothStroke(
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

export function drawShape(
  ctx: CanvasRenderingContext2D,
  shape: ShapeObject
): void {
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

export function drawTextObjects(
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
