import { useEffect, useRef, type FC } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal } from '@/components/ui/modal';
import { Spinner } from '@/components/ui/spinner';
import type { Camera } from '@/features/cameras/types/camera.types';
import { useCameraDebugPreview } from '../hooks/use-camera-debug-preview';
import { renderDebugPreviewOnCanvas } from '../utils/draw-debug-overlay';

interface CameraDebugPreviewModalProps {
  camera: Camera | null;
  open: boolean;
  onClose: () => void;
}

export const CameraDebugPreviewModal: FC<CameraDebugPreviewModalProps> = ({
  camera,
  open,
  onClose,
}) => {
  const { t, i18n } = useTranslation('dashboard');
  const { frame, previewFps, error, starting } = useCameraDebugPreview({ camera, open });
  const imgRef = useRef<HTMLImageElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const imageSrc = frame ? `data:image/jpeg;base64,${frame.imageBase64}` : '';

  useEffect(() => {
    if (!frame || !imgRef.current || !canvasRef.current || !containerRef.current) return;

    const img = imgRef.current;
    const canvas = canvasRef.current;
    const container = containerRef.current;

    const paint = () => {
      const rect = container.getBoundingClientRect();
      const cw = Math.floor(rect.width);
      const ch = Math.floor(rect.height);
      if (cw <= 0 || ch <= 0) return;

      const iw = img.naturalWidth > 0 ? img.naturalWidth : frame.width;
      const ih = img.naturalHeight > 0 ? img.naturalHeight : frame.height;

      canvas.width = cw;
      canvas.height = ch;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      renderDebugPreviewOnCanvas(ctx, img, frame, {
        containerWidth: cw,
        containerHeight: ch,
        imageWidth: iw,
        imageHeight: ih,
      });
    };

    const schedulePaint = () => {
      requestAnimationFrame(() => {
        void img.decode?.().then(paint).catch(paint);
      });
    };

    schedulePaint();
    const ro = new ResizeObserver(() => {
      schedulePaint();
    });
    ro.observe(container);

    if (!(img.complete && img.naturalWidth > 0)) {
      img.onload = schedulePaint;
    }

    return () => {
      ro.disconnect();
      img.onload = null;
    };
  }, [frame, imageSrc]);

  const title = camera
    ? t('debugPreview.title', { name: camera.name, id: camera.id })
    : t('debugPreview.titleFallback');

  return (
    <Modal isOpen={open} onClose={onClose} title={title} className="max-w-5xl">
      <div className="space-y-4">
        <div className="flex flex-wrap gap-3 text-xs text-neutral-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded border-2 border-blue-600" aria-hidden />
            {t('debugPreview.legendPerson')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="w-3 h-3 rounded border-2 border-orange-500 border-dashed"
              aria-hidden
            />
            {t('debugPreview.legendTrack')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded bg-green-500/40 border border-green-600" aria-hidden />
            {t('debugPreview.legendIou')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded border-2 border-yellow-500" aria-hidden />
            {t('debugPreview.legendFace')}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-0.5 bg-green-500" aria-hidden />
            {t('debugPreview.legendSkeleton')}
          </span>
          {previewFps > 0 && (
            <span className="ml-auto tabular-nums">{t('debugPreview.fps', { fps: previewFps })}</span>
          )}
        </div>

        {frame && frame.iouMatchThreshold != null && (
          <p className="text-xs text-neutral-500 font-mono tabular-nums">
            {t('debugPreview.iouThreshold', {
              pct: Math.round(frame.iouMatchThreshold * 100),
            })}
          </p>
        )}

        {frame && (
          <p className="text-xs text-neutral-400 font-mono tabular-nums">
            {t('debugPreview.frameTime', {
              time: new Intl.DateTimeFormat(i18n.language?.startsWith('vi') ? 'vi-VN' : 'en-GB', {
                dateStyle: 'short',
                timeStyle: 'medium',
              }).format(
                new Date(frame.timestamp > 1e12 ? frame.timestamp : frame.timestamp * 1000),
              ),
            })}
          </p>
        )}

        <div
          ref={containerRef}
          className="relative w-full aspect-video bg-neutral-900 rounded-lg overflow-hidden"
        >
          {(starting || (!frame && !error)) && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 z-10">
              <Spinner />
              <p className="text-sm text-neutral-300">{t('debugPreview.connecting')}</p>
            </div>
          )}
          {error && (
            <p className="text-sm text-danger-400 px-4 text-center absolute inset-0 flex items-center justify-center z-10">
              {error}
            </p>
          )}
          {imageSrc && (
            <>
              <img
                ref={imgRef}
                src={imageSrc}
                alt=""
                decoding="async"
                className="hidden"
                aria-hidden
              />
              <canvas
                ref={canvasRef}
                className="absolute inset-0 z-[1] block h-full w-full pointer-events-none"
              />
            </>
          )}
        </div>

        <p className="text-xs text-neutral-500">{t('debugPreview.hint')}</p>

        <div className="flex justify-end">
          <button type="button" className="btn-secondary btn-sm" onClick={onClose}>
            {t('debugPreview.close')}
          </button>
        </div>
      </div>
    </Modal>
  );
};
