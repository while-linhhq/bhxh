"""Per-camera FPS counters and Redis/WebSocket stats publishing."""
import json
import logging
import threading
import time
from typing import Optional

from app.core.config import settings
from app.storage import redis_client

logger = logging.getLogger(__name__)

REDIS_KEY = 'bhxh:v1:live:camera_stats'
CHANNEL = 'camera_stats'


class CameraMetrics:
    """Thread-safe capture/inference counters with periodic FPS publish."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._capture_counts: dict[str, int] = {}
        self._inference_counts: dict[str, int] = {}
        self._last_fps: dict[str, dict[str, float]] = {}
        self._alive: dict[str, bool] = {}
        # Rolling window for live FPS (used by get_status between publishes)
        self._window_start: dict[str, float] = {}
        self._window_capture: dict[str, int] = {}
        self._window_inference: dict[str, int] = {}
        self._running = False
        self._thread: Optional[threading.Thread] = None
        self._logged_publish = False

    def start(self) -> None:
        self._running = True
        self._thread = threading.Thread(
            target=self._publish_loop, daemon=True, name='camera-metrics',
        )
        self._thread.start()
        logger.info(
            'CameraMetrics started — publish every %.1fs',
            settings.camera_stats_interval_sec,
        )

    def stop(self) -> None:
        self._running = False

    def _reset_window(self, camera_id: str, now: float | None = None) -> None:
        t = now if now is not None else time.monotonic()
        self._window_start[camera_id] = t
        self._window_capture[camera_id] = self._capture_counts.get(camera_id, 0)
        self._window_inference[camera_id] = self._inference_counts.get(camera_id, 0)

    def register_camera(self, camera_id: str) -> None:
        with self._lock:
            self._capture_counts[camera_id] = 0
            self._inference_counts[camera_id] = 0
            self._last_fps[camera_id] = {'capture_fps': 0.0, 'inference_fps': 0.0}
            self._alive[camera_id] = True
            self._reset_window(camera_id)

    def remove_camera(self, camera_id: str) -> None:
        with self._lock:
            for store in (
                self._capture_counts,
                self._inference_counts,
                self._last_fps,
                self._alive,
                self._window_start,
                self._window_capture,
                self._window_inference,
            ):
                store.pop(camera_id, None)

    def record_capture(self, camera_id: str) -> None:
        with self._lock:
            self._capture_counts[camera_id] = self._capture_counts.get(camera_id, 0) + 1

    def record_inference(self, camera_id: str) -> None:
        with self._lock:
            self._inference_counts[camera_id] = self._inference_counts.get(camera_id, 0) + 1

    def _live_fps(self, camera_id: str, now: float) -> tuple[float, float]:
        """FPS since last window reset (publish loop or register)."""
        started = self._window_start.get(camera_id, now)
        elapsed = max(now - started, 1e-3)
        cap_delta = self._capture_counts.get(camera_id, 0) - self._window_capture.get(camera_id, 0)
        inf_delta = self._inference_counts.get(camera_id, 0) - self._window_inference.get(camera_id, 0)
        return cap_delta / elapsed, inf_delta / elapsed

    def get_status_snapshot(self) -> list[dict]:
        with self._lock:
            now = time.monotonic()
            rows: list[dict] = []
            for cid in sorted(self._last_fps.keys()):
                live_cap, live_inf = self._live_fps(cid, now)
                published = self._last_fps.get(cid, {})
                capture_fps = max(live_cap, published.get('capture_fps', 0.0))
                inference_fps = max(live_inf, published.get('inference_fps', 0.0))
                rows.append({
                    'camera_id': cid,
                    'alive': self._alive.get(cid, False),
                    'capture_fps': round(capture_fps, 1),
                    'inference_fps': round(inference_fps, 1),
                })
            return rows

    def _publish_loop(self) -> None:
        interval = max(0.5, settings.camera_stats_interval_sec)

        while self._running:
            time.sleep(interval)
            now = time.monotonic()

            with self._lock:
                cameras_payload = []
                for cid in sorted(self._last_fps.keys()):
                    capture_fps, inference_fps = self._live_fps(cid, now)
                    self._last_fps[cid] = {
                        'capture_fps': capture_fps,
                        'inference_fps': inference_fps,
                    }
                    self._reset_window(cid, now)
                    cameras_payload.append({
                        'camera_id': cid,
                        'capture_fps': round(capture_fps, 1),
                        'inference_fps': round(inference_fps, 1),
                        'alive': self._alive.get(cid, False),
                    })

            if not cameras_payload:
                continue

            payload = json.dumps({
                'cameras': cameras_payload,
                'timestamp': time.time(),
            })
            try:
                r = redis_client.get_sync_redis()
                r.publish(CHANNEL, payload)
                ttl = max(2, int(interval * 3))
                r.setex(REDIS_KEY, ttl, payload)
                if not self._logged_publish:
                    self._logged_publish = True
                    logger.info(
                        'CameraMetrics first publish: %s',
                        cameras_payload,
                    )
            except Exception as exc:
                logger.warning('CameraMetrics publish error: %s', exc)


metrics = CameraMetrics()
