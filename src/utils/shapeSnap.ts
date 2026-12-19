import type { Point, ShapeObject } from '../types/whiteboard';
import { uid } from './mediaProcessor';

function dist(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function distToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

function computePathLength(pts: Point[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += dist(pts[i - 1], pts[i]);
  }
  return len;
}

export function detectSnappedShape(
  points: Point[],
  scale: number,
  color: string,
  strokeWidth: number,
  userId: string
): ShapeObject | null {
  if (points.length < 4) return null;

  const totalLen = computePathLength(points);
  if (totalLen * scale < 38) return null;

  const start = points[0];
  const end = points[points.length - 1];

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }

  const w = maxX - minX;
  const h = maxY - minY;
  const diag = Math.hypot(w, h);
  const endGap = dist(start, end);

  // 1. Check closed shapes (Rectangle or Circle/Ellipse)
  if (
    endGap <= Math.max(32 / scale, diag * 0.3) &&
    w * scale >= 24 &&
    h * scale >= 24 &&
    Math.min(w, h) / Math.max(1, Math.max(w, h)) >= 0.16
  ) {
    const cx = (minX + maxX) / 2;
    const cy = (minY + maxY) / 2;
    const rx = Math.max(1, w / 2);
    const ry = Math.max(1, h / 2);
    const minHalf = Math.max(1, Math.min(rx, ry));

    let rectSqErr = 0;
    let ellipseSqErr = 0;

    for (const p of points) {
      const dRect = Math.min(
        Math.abs(p.x - minX),
        Math.abs(maxX - p.x),
        Math.abs(p.y - minY),
        Math.abs(maxY - p.y)
      );
      const normRectErr = dRect / minHalf;
      rectSqErr += normRectErr * normRectErr;

      const u = (p.x - cx) / rx;
      const v = (p.y - cy) / ry;
      const normEllipseErr = Math.abs(Math.hypot(u, v) - 1);
      ellipseSqErr += normEllipseErr * normEllipseErr;
    }

    const rectRms = Math.sqrt(rectSqErr / points.length);
    const ellipseRms = Math.sqrt(ellipseSqErr / points.length);

    if (Math.min(rectRms, ellipseRms) <= 0.34) {
      const shapeType = ellipseRms < rectRms * 0.94 ? 'ellipse' : 'rect';
      return {
        id: uid('shp'),
        userId,
        type: shapeType,
        x1: minX,
        y1: minY,
        x2: maxX,
        y2: maxY,
        color,
        strokeWidth,
        createdAt: Date.now(),
      };
    }
  }

  // 2. Check Arrow (straight shaft to furthest tip + short returning arrowhead wing)
  let tipIdx = 0;
  let maxFromStart = 0;
  for (let i = 1; i < points.length; i++) {
    const d = dist(start, points[i]);
    if (d > maxFromStart) {
      maxFromStart = d;
      tipIdx = i;
    }
  }

  if (tipIdx >= 3 && tipIdx < points.length - 2 && maxFromStart * scale >= 38) {
    const tip = points[tipIdx];
    let maxShaftDev = 0;
    for (let i = 1; i < tipIdx; i++) {
      maxShaftDev = Math.max(maxShaftDev, distToSegment(points[i], start, tip));
    }
    const tailLen = computePathLength(points.slice(tipIdx));
    const shaftVecX = tip.x - start.x;
    const shaftVecY = tip.y - start.y;
    const wingVecX = end.x - tip.x;
    const wingVecY = end.y - tip.y;
    const dot = shaftVecX * wingVecX + shaftVecY * wingVecY;

    if (
      maxShaftDev <= Math.max(14 / scale, maxFromStart * 0.11) &&
      tailLen >= maxFromStart * 0.08 &&
      tailLen <= maxFromStart * 0.65 &&
      dot < 0
    ) {
      return {
        id: uid('shp'),
        userId,
        type: 'arrow',
        x1: start.x,
        y1: start.y,
        x2: tip.x,
        y2: tip.y,
        color,
        strokeWidth,
        createdAt: Date.now(),
      };
    }
  }

  // 3. Check Straight Line
  const directDist = dist(start, end);
  if (directDist * scale >= 32 && totalLen <= directDist * 1.18) {
    let maxDev = 0;
    for (let i = 1; i < points.length - 1; i++) {
      maxDev = Math.max(maxDev, distToSegment(points[i], start, end));
    }
    if (maxDev <= Math.max(12 / scale, directDist * 0.085)) {
      return {
        id: uid('shp'),
        userId,
        type: 'line',
        x1: start.x,
        y1: start.y,
        x2: end.x,
        y2: end.y,
        color,
        strokeWidth,
        createdAt: Date.now(),
      };
    }
  }

  return null;
}
