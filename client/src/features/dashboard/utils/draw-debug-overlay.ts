import type { DebugFrameEvent, DebugFramePerson } from '../types/debug-frame.types';

function trackStateColors(state?: DebugFramePerson['trackState']) {
  switch (state) {
    case 'TENTATIVE':
      return { stroke: '#9ca3af', labelBg: 'rgba(156, 163, 175, 0.92)' };
    case 'LOST':
      return { stroke: '#f97316', labelBg: 'rgba(249, 115, 22, 0.9)' };
    case 'CONFIRMED':
    default:
      return { stroke: '#2563eb', labelBg: 'rgba(37, 99, 235, 0.9)' };
  }
}

export interface DebugOverlayLayout {
  containerWidth: number;
  containerHeight: number;
  /** Bbox coordinate space (must match JPEG pixel size from server). */
  imageWidth: number;
  imageHeight: number;
}

/** Letterbox like CSS `object-contain`: image drawn in (ox,oy,dw,dh) inside container. */
export function getPreviewLetterbox(layout: DebugOverlayLayout) {
  const { containerWidth: cw, containerHeight: ch, imageWidth: iw, imageHeight: ih } = layout;
  if (iw <= 0 || ih <= 0 || cw <= 0 || ch <= 0) {
    return { scale: 1, ox: 0, oy: 0, dw: cw, dh: ch };
  }
  const scale = Math.min(cw / iw, ch / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  const ox = (cw - dw) / 2;
  const oy = (ch - dh) / 2;
  return { scale, ox, oy, dw, dh };
}

function drawOverlayOnly(
  ctx: CanvasRenderingContext2D,
  frame: DebugFrameEvent,
  layout: DebugOverlayLayout,
) {
  const { scale, ox, oy, dw, dh } = getPreviewLetterbox(layout);

  const sx = (x: number) => ox + x * scale;
  const sy = (y: number) => oy + y * scale;

  const clipPad = 1;
  ctx.save();
  ctx.beginPath();
  ctx.rect(ox - clipPad, oy - clipPad, dw + clipPad * 2, dh + clipPad * 2);
  ctx.clip();

  const iouThresh = frame.iouMatchThreshold ?? 0.8;

  for (const person of frame.persons) {
    const [x1, y1, x2, y2] = person.bbox;

    if (person.iouIntersection) {
      const [ix1, iy1, ix2, iy2] = person.iouIntersection;
      const matched = person.iouMatched ?? (person.iou != null && person.iou >= iouThresh);
      ctx.fillStyle = matched ? 'rgba(34, 197, 94, 0.35)' : 'rgba(239, 68, 68, 0.35)';
      ctx.fillRect(sx(ix1), sy(iy1), sx(ix2) - sx(ix1), sy(iy2) - sy(iy1));
      ctx.strokeStyle = matched ? '#16a34a' : '#dc2626';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(sx(ix1), sy(iy1), sx(ix2) - sx(ix1), sy(iy2) - sy(iy1));
    }

    const detColors = trackStateColors(person.trackState);
    ctx.strokeStyle = detColors.stroke;
    ctx.lineWidth = 2;
    ctx.strokeRect(sx(x1), sy(y1), sx(x2) - sx(x1), sy(y2) - sy(y1));

    const primary =
      person.globalId?.trim() ||
      (person.trackId != null ? `loc#${person.trackId}` : '');
    const stateLabel = person.trackState ?? '';
    let identitySub = '';
    if (person.identityType === 'employee' && person.identityId) {
      identitySub = `emp ${person.identityId.slice(0, 8)}`;
    } else if (person.identityType === 'stranger') {
      identitySub = 'stranger';
    }

    if (primary || stateLabel) {
      ctx.font = '11px ui-monospace, monospace';
      const lines = [primary, stateLabel, identitySub].filter(Boolean);
      const widths = lines.map((line) => ctx.measureText(line).width);
      const tw = Math.max(...widths, 0) + 8;
      const th = 14 * lines.length + 4;
      ctx.fillStyle = detColors.labelBg;
      ctx.fillRect(sx(x1), sy(y1) - th - 2, tw, th);
      ctx.fillStyle = '#fff';
      lines.forEach((line, i) => {
        ctx.fillText(line, sx(x1) + 4, sy(y1) - th + 12 + i * 14);
      });
    }

    if (person.iou != null && person.trackState === 'CONFIRMED') {
      const pct = `${Math.round(person.iou * 100)}%`;
      const ok = person.iouMatched ?? person.iou >= iouThresh;
      const label = `IoU ${pct}${ok ? '' : ` <${Math.round(iouThresh * 100)}%`}`;
      ctx.font = '10px ui-monospace, monospace';
      const tw = ctx.measureText(label).width + 6;
      const ly = sy(y2) + 4;
      ctx.fillStyle = ok ? 'rgba(22, 163, 74, 0.92)' : 'rgba(220, 38, 38, 0.92)';
      ctx.fillRect(sx(x1), ly, tw, 14);
      ctx.fillStyle = '#fff';
      ctx.fillText(label, sx(x1) + 3, ly + 11);
    }

  }

  for (const face of frame.faces) {
    const [x1, y1, x2, y2] = face.bbox;
    ctx.strokeStyle = '#eab308';
    ctx.lineWidth = 2;
    ctx.strokeRect(sx(x1), sy(y1), sx(x2) - sx(x1), sy(y2) - sy(y1));
    if (face.quality != null) {
      ctx.fillStyle = 'rgba(234, 179, 8, 0.9)';
      ctx.font = '11px system-ui, sans-serif';
      const label = `${Math.round(face.quality * 100)}%`;
      ctx.fillText(label, sx(x1), sy(y2) + 14);
    }
  }

  ctx.restore();
}

/**
 * Single canvas: clear → draw JPEG letterboxed → overlay.
 * Canvas bitmap size must equal layout.containerWidth/Height (modal preview area).
 */
export function renderDebugPreviewOnCanvas(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  frame: DebugFrameEvent,
  layout: DebugOverlayLayout,
) {
  const { containerWidth: cw, containerHeight: ch } = layout;
  ctx.clearRect(0, 0, cw, ch);

  const { ox, oy, dw, dh } = getPreviewLetterbox(layout);
  const { imageWidth: iw, imageHeight: ih } = layout;
  if (iw > 0 && ih > 0 && dw > 0 && dh > 0) {
    ctx.drawImage(image, 0, 0, iw, ih, ox, oy, dw, dh);
  }

  drawOverlayOnly(ctx, frame, layout);
}

/** Overlay only (e.g. tests); prefer `renderDebugPreviewOnCanvas` in the modal. */
export function drawDebugOverlay(
  ctx: CanvasRenderingContext2D,
  frame: DebugFrameEvent,
  layout: DebugOverlayLayout,
) {
  ctx.clearRect(0, 0, layout.containerWidth, layout.containerHeight);
  drawOverlayOnly(ctx, frame, layout);
}
