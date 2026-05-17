import { useEffect } from 'react';

import { subscribeCameraStatsStream } from '../services/camera-stats-sse';
import { useDashboardStore } from '../store/dashboard-store';

const RECONNECT_MS = 3000;

/** Live camera FPS via SSE — replaces HTTP polling and socket camera_stats. */
export function useCameraStatsSse() {
  const setCameraStats = useDashboardStore((s) => s.setCameraStats);

  useEffect(() => {
    let stopped = false;
    let cleanup: (() => void) | undefined;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;

    const connect = () => {
      if (stopped) return;
      cleanup?.();
      cleanup = subscribeCameraStatsStream(
        (payload) => {
          if (!stopped) {
            setCameraStats(payload);
          }
        },
        () => {
          if (!stopped) {
            reconnectTimer = setTimeout(connect, RECONNECT_MS);
          }
        },
      );
    };

    connect();

    return () => {
      stopped = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      cleanup?.();
    };
  }, [setCameraStats]);
}
