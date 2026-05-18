import type { DebugFrameEvent } from '../types/debug-frame.types';

const POSE_EDGES: [number, number][] = [
  [0, 1], [0, 2], [1, 3], [2, 4],
  [5, 6], [5, 7], [7, 9], [6, 8], [8, 10],
  [5, 11], [6, 12], [11, 12],
  [11, 13], [13, 15], [12, 14], [14, 16],
];

export interface DebugOverlayLayout {
  containerWidth: number;
  containerHeight: number;
  /** Bbox / keypoint coordinate space (must match JPEG pixel size from server). */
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

  for (const person of frame.persons) {
    const [x1, y1, x2, y2] = person.bbox;
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 2;
    ctx.strokeRect(sx(x1), sy(y1), sx(x2) - sx(x1), sy(y2) - sy(y1));

    const primary =
      person.globalId?.trim() ||
      (person.trackId != null ? `loc#${person.trackId}` : '');
    if (primary) {
      let sub = '';
      if (person.identityType === 'employee' && person.identityId) {
        sub = `emp ${person.identityId.slice(0, 8)}`;
      } else if (person.identityType === 'stranger') {
        sub = 'stranger';
      } else if (person.identityType === 'unknown') {
        sub = 'pending';
      }
      ctx.font = '11px ui-monospace, monospace';
      const w1 = ctx.measureText(primary).width;
      const w2 = sub ? ctx.measureText(sub).width : 0;
      const tw = Math.max(w1, w2) + 8;
      const th = sub ? 32 : 18;
      ctx.fillStyle = 'rgba(37, 99, 235, 0.9)';
      ctx.fillRect(sx(x1), sy(y1) - th - 2, tw, th);
      ctx.fillStyle = '#fff';
      ctx.fillText(primary, sx(x1) + 4, sy(y1) - (sub ? 17 : 5));
      if (sub) {
        ctx.fillStyle = 'rgba(255,255,255,0.88)';
        ctx.fillText(sub, sx(x1) + 4, sy(y1) - 4);
      }
    }

    if (person.keypoints && person.keypoints.length > 0) {
      ctx.strokeStyle = '#22c55e';
      ctx.lineWidth = 1.5;
      for (const [a, b] of POSE_EDGES) {
        const pa = person.keypoints[a];
        const pb = person.keypoints[b];
        if (!pa || !pb || pa[2] < 0.3 || pb[2] < 0.3) continue;
        ctx.beginPath();
        ctx.moveTo(sx(pa[0]), sy(pa[1]));
        ctx.lineTo(sx(pb[0]), sy(pb[1]));
        ctx.stroke();
      }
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
