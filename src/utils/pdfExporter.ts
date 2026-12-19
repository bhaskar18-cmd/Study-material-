import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { jsPDF } from 'jspdf';
import type { BoardPage, CameraState, MediaObject } from '../types/whiteboard';
import {
  drawBackground,
  drawShape,
  drawSmoothStroke,
  drawStickyNotes,
  drawTextObjects,
  getShapeBounds,
} from './canvasRenderer';

const A4_SHORT = 1240; // ~150 DPI A4 short edge
const A4_LONG = 1754; // ~150 DPI A4 long edge

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function computePageBounds(
  page: BoardPage,
  measureCtx: CanvasRenderingContext2D | null
): { minX: number; minY: number; maxX: number; maxY: number } | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const expand = (x1: number, y1: number, x2: number, y2: number) => {
    if (x1 < minX) minX = x1;
    if (y1 < minY) minY = y1;
    if (x2 > maxX) maxX = x2;
    if (y2 > maxY) maxY = y2;
  };

  for (const media of page.mediaItems) {
    expand(media.x, media.y, media.x + media.width, media.y + media.height);
  }

  for (const stroke of page.strokes) {
    if (stroke.isEraser || stroke.points.length === 0) continue;
    const pad = Math.max(2, stroke.size / 2);
    for (const pt of stroke.points) {
      expand(pt.x - pad, pt.y - pad, pt.x + pad, pt.y + pad);
    }
  }

  for (const shape of page.shapes) {
    const bounds = getShapeBounds(shape);
    const pad = Math.max(2, shape.strokeWidth / 2);
    expand(
      bounds.minX - pad,
      bounds.minY - pad,
      bounds.maxX + pad,
      bounds.maxY + pad
    );
  }

  for (const item of page.textItems) {
    if (!item.text.trim()) continue;
    const fontSize = item.fontSize || 20;
    const lines = item.text.split('\n');
    const lineHeight = fontSize * 1.28;
    let maxW = 40;
    if (measureCtx) {
      measureCtx.font = `500 ${fontSize}px "DM Sans", system-ui, sans-serif`;
      for (const line of lines) {
        maxW = Math.max(maxW, measureCtx.measureText(line).width);
      }
    } else {
      for (const line of lines) {
        maxW = Math.max(maxW, line.length * fontSize * 0.6);
      }
    }
    expand(item.x, item.y, item.x + maxW, item.y + lines.length * lineHeight);
  }

  for (const sticky of page.stickyNotes || []) {
    expand(sticky.x, sticky.y, sticky.x + sticky.width, sticky.y + sticky.height);
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
    return null;
  }

  return { minX, minY, maxX, maxY };
}

async function renderBoardPageToJpeg(page: BoardPage): Promise<{
  dataUrl: string;
  orientation: 'portrait' | 'landscape';
}> {
  const pageCanvas = document.createElement('canvas');
  const measureCtx = pageCanvas.getContext('2d');
  const bounds = computePageBounds(page, measureCtx);

  let orientation: 'portrait' | 'landscape' = 'portrait';
  let canvasW = A4_SHORT;
  let canvasH = A4_LONG;
  let cam: CameraState = {
    scale: 1,
    offsetX: canvasW / 2,
    offsetY: canvasH / 2,
  };

  if (bounds) {
    const contentW = Math.max(40, bounds.maxX - bounds.minX);
    const contentH = Math.max(40, bounds.maxY - bounds.minY);
    if (contentW > contentH * 1.12) {
      orientation = 'landscape';
      canvasW = A4_LONG;
      canvasH = A4_SHORT;
    }

    const margin = 56;
    const availW = canvasW - margin * 2;
    const availH = canvasH - margin * 2;
    const rawScale = Math.min(availW / contentW, availH / contentH);
    const scale = Math.max(0.05, Math.min(3.0, rawScale));
    const centerX = (bounds.minX + bounds.maxX) / 2;
    const centerY = (bounds.minY + bounds.maxY) / 2;

    cam = {
      scale,
      offsetX: canvasW / 2 - centerX * scale,
      offsetY: canvasH / 2 - centerY * scale,
    };
  }

  pageCanvas.width = canvasW;
  pageCanvas.height = canvasH;

  const ctx = pageCanvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize PDF canvas context.');
  }

  const inkCanvas = document.createElement('canvas');
  inkCanvas.width = canvasW;
  inkCanvas.height = canvasH;
  const inkCtx = inkCanvas.getContext('2d');
  if (!inkCtx) {
    throw new Error('Could not initialize ink canvas context.');
  }

  // Load media images for this page
  const loadedMedia = await Promise.all(
    page.mediaItems.map(async (item): Promise<{ item: MediaObject; img: HTMLImageElement | null }> => ({
      item,
      img: await loadImage(item.src),
    }))
  );

  // 1. Background
  ctx.save();
  drawBackground(ctx, page.backgroundStyle, cam, canvasW, canvasH);

  // 2. Media items underneath strokes & shapes
  ctx.translate(cam.offsetX, cam.offsetY);
  ctx.scale(cam.scale, cam.scale);

  for (const { item, img } of loadedMedia) {
    if (!img) continue;
    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.14)';
    ctx.shadowBlur = 18 / cam.scale;
    ctx.shadowOffsetY = 4 / cam.scale;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(item.x, item.y, item.width, item.height);
    ctx.restore();

    ctx.drawImage(img, item.x, item.y, item.width, item.height);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
    ctx.lineWidth = 1 / cam.scale;
    ctx.strokeRect(item.x, item.y, item.width, item.height);
  }
  ctx.restore();

  // 3. Isolated ink layer (handles destination-out erasers cleanly)
  inkCtx.save();
  inkCtx.clearRect(0, 0, canvasW, canvasH);
  inkCtx.translate(cam.offsetX, cam.offsetY);
  inkCtx.scale(cam.scale, cam.scale);
  for (const stroke of page.strokes) {
    drawSmoothStroke(inkCtx, stroke);
  }
  inkCtx.restore();

  ctx.save();
  ctx.drawImage(inkCanvas, 0, 0);
  ctx.restore();

  // 4. Shapes, Text annotations & Sticky Notes
  ctx.save();
  ctx.translate(cam.offsetX, cam.offsetY);
  ctx.scale(cam.scale, cam.scale);
  for (const shape of page.shapes) {
    drawShape(ctx, shape);
  }
  drawTextObjects(ctx, page.textItems, false);
  drawStickyNotes(ctx, page.stickyNotes || []);
  ctx.restore();

  return {
    dataUrl: pageCanvas.toDataURL('image/jpeg', 0.92),
    orientation,
  };
}

export async function exportBoardsToPdf(
  pages: BoardPage[],
  fileName: string
): Promise<'saved' | 'shared' | 'cancelled'> {
  if (pages.length === 0) {
    throw new Error('No pages available to export.');
  }

  const safeName = fileName.toLowerCase().endsWith('.pdf')
    ? fileName
    : `${fileName}.pdf`;

  let doc: jsPDF | null = null;

  for (let i = 0; i < pages.length; i++) {
    const rendered = await renderBoardPageToJpeg(pages[i]);
    if (!doc) {
      doc = new jsPDF({
        orientation: rendered.orientation,
        unit: 'mm',
        format: 'a4',
        compress: true,
      });
    } else {
      doc.addPage('a4', rendered.orientation);
    }

    const pdfW = doc.internal.pageSize.getWidth();
    const pdfH = doc.internal.pageSize.getHeight();
    doc.addImage(rendered.dataUrl, 'JPEG', 0, 0, pdfW, pdfH, undefined, 'FAST');
  }

  if (!doc) {
    throw new Error('Failed to generate PDF document.');
  }

  if (Capacitor.isNativePlatform()) {
    const dataUri = doc.output('datauristring');
    const base64 = dataUri.includes(',') ? dataUri.split(',')[1] : dataUri;

    const saved = await Filesystem.writeFile({
      path: safeName,
      data: base64,
      directory: Directory.Cache,
    });

    try {
      await Share.share({
        title: safeName,
        text: 'Exported from StudyBoard',
        url: saved.uri,
        dialogTitle: 'Save or Share StudyBoard PDF',
      });
      return 'shared';
    } catch (err) {
      const msg = err instanceof Error ? err.message.toLowerCase() : '';
      if (msg.includes('cancel') || msg.includes('abort')) {
        return 'cancelled';
      }
      throw err;
    }
  }

  doc.save(safeName);
  return 'saved';
}
