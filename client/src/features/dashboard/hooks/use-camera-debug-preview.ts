import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  getSocket,
  joinDebugPreviewRoom,
  leaveDebugPreviewRoom,
  waitForSocketConnect,
} from '@/services/socket';
import { setDebugPreview, startCamera } from '@/features/cameras/services/cameras-api';
import type { Camera } from '@/features/cameras/types/camera.types';
import type { DebugFrameEvent } from '../types/debug-frame.types';

interface UseCameraDebugPreviewOptions {
  camera: Camera | null;
  open: boolean;
}

export function useCameraDebugPreview({ camera, open }: UseCameraDebugPreviewOptions) {
  const qc = useQueryClient();
  const [frame, setFrame] = useState<DebugFrameEvent | null>(null);
  const [previewFps, setPreviewFps] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const frameTimesRef = useRef<number[]>([]);
  const activeCameraIdRef = useRef<string | null>(null);

  const teardown = useCallback(async (cameraId: string) => {
    leaveDebugPreviewRoom(cameraId);
    try {
      await setDebugPreview(cameraId, false);
    } catch {
      /* best-effort */
    }
  }, []);

  useEffect(() => {
    if (!open || !camera) {
      return undefined;
    }

    const cam = camera;
    const cameraId = cam.id;
    activeCameraIdRef.current = cameraId;
    let cancelled = false;

    const onFrame = (data: DebugFrameEvent) => {
      if (cancelled || data.cameraId !== cameraId) return;
      setFrame(data);
      const now = performance.now();
      const times = frameTimesRef.current.filter((t) => now - t < 2000);
      times.push(now);
      frameTimesRef.current = times;
      if (times.length >= 2) {
        const span = (times[times.length - 1] - times[0]) / 1000;
        setPreviewFps(span > 0 ? Math.round((times.length - 1) / span) : 0);
      }
    };

    async function bootstrap() {
      setStarting(true);
      setError(null);
      setFrame(null);
      frameTimesRef.current = [];

      try {
        if (!cam.isActive) {
          await startCamera(cameraId);
          await qc.invalidateQueries({ queryKey: ['cameras'] });
        }
        await waitForSocketConnect();
        const socket = getSocket();
        socket.on('debug_frame', onFrame);
        joinDebugPreviewRoom(cameraId);
        await setDebugPreview(cameraId, true);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to start preview');
        }
      } finally {
        if (!cancelled) setStarting(false);
      }
    }

    void bootstrap();

    return () => {
      cancelled = true;
      activeCameraIdRef.current = null;
      getSocket().off('debug_frame', onFrame);
      void teardown(cameraId);
      setFrame(null);
      setPreviewFps(0);
    };
  }, [open, camera, qc, teardown]);

  return { frame, previewFps, error, starting };
}
