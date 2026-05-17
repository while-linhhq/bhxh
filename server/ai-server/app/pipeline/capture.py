import logging
import os
import queue
import threading
import time
from typing import Any

import cv2

from app.core import app_settings_overrides as app_db
from app.core.config import settings
from app.pipeline.camera_metrics import metrics

logger = logging.getLogger(__name__)

FRAME_QUEUE_MAXSIZE = 1

# Applied before any VideoCapture — must not use setdefault (stale shell env).
os.environ['OPENCV_FFMPEG_CAPTURE_OPTIONS'] = settings.rtsp_ffmpeg_options


def _apply_ffmpeg_log_level() -> None:
    """Suppress libav HEVC reference warnings on stderr when joining mid-GOP."""
    for key in ('OPENCV_FFMPEG_LOGLEVEL', 'AV_LOG_LEVEL'):
        os.environ.setdefault(key, '-8')  # AV_LOG_QUIET


_apply_ffmpeg_log_level()


class CameraCapture(threading.Thread):
    """Dedicated thread per camera. Reads RTSP stream and pushes frames to a queue.

    Always discards old frames when the queue is full — prevents latency buildup.
    """

    def __init__(self, camera_id: str, rtsp_url: str, frame_queue: queue.Queue) -> None:
        super().__init__(daemon=True, name=f'capture-{camera_id}')
        self.camera_id = camera_id
        self.rtsp_url = rtsp_url
        self.queue = frame_queue
        self._stop_event = threading.Event()

    # ------------------------------------------------------------------
    def run(self) -> None:
        cap = self._open_cap()
        frame_count = 0
        last_enqueue = 0.0
        consecutive_fails = 0

        body_fps = app_db.runtime_int(
            'body_track_fps', settings.body_track_fps, 1, 120,
        )
        frame_interval = 1.0 / body_fps

        while not self._stop_event.is_set():
            # Pace reads to body_fps — avoids decoding entire RTSP rate then dropping frames.
            wait = frame_interval - (time.time() - last_enqueue)
            if last_enqueue > 0 and wait > 0:
                time.sleep(wait)

            ret, frame = cap.read()
            if not ret or frame is None or frame.size == 0:
                consecutive_fails += 1
                sleep_sec = min(consecutive_fails * 1.0, 10.0)
                logger.warning(
                    'Camera %s: read failed (%d consecutive), reconnecting in %.0fs…',
                    self.camera_id, consecutive_fails, sleep_sec,
                )
                time.sleep(sleep_sec)
                cap.release()
                cap = self._open_cap()
                continue

            consecutive_fails = 0
            last_enqueue = time.time()

            frame_count += 1
            item: dict[str, Any] = {
                'camera_id': self.camera_id,
                'frame': frame,
                'timestamp': time.time(),
                'frame_count': frame_count,
            }

            if self.queue.full():
                try:
                    self.queue.get_nowait()
                except queue.Empty:
                    pass
            self.queue.put_nowait(item)
            metrics.record_capture(self.camera_id)

        cap.release()
        logger.info('Camera %s capture stopped', self.camera_id)

    def stop(self) -> None:
        self._stop_event.set()

    def _flush_until_stable(self, cap: cv2.VideoCapture) -> None:
        """Drain RTSP until HEVC/H.264 decoder has a keyframe — avoids corrupt first frames."""
        limit = max(0, settings.rtsp_post_connect_flush_frames)
        if limit == 0:
            return

        good_streak = 0
        flushed = 0
        ref_shape: tuple[int, int] | None = None

        for _ in range(limit):
            ret, frame = cap.read()
            if not ret or frame is None or frame.size == 0:
                good_streak = 0
                continue
            h, w = frame.shape[:2]
            if ref_shape is None:
                ref_shape = (h, w)
            if (h, w) != ref_shape:
                good_streak = 0
                ref_shape = (h, w)
                continue
            good_streak += 1
            flushed += 1
            if good_streak >= 3:
                logger.info(
                    'Camera %s: RTSP decoder synced after %d flush reads',
                    self.camera_id, flushed,
                )
                return

        logger.warning(
            'Camera %s: RTSP flush hit limit (%d) — stream may still be mid-GOP; '
            'consider substream H.264 (e.g. Hikvision channel 102)',
            self.camera_id, limit,
        )

    def _open_cap(self) -> cv2.VideoCapture:
        cap = cv2.VideoCapture(self.rtsp_url, cv2.CAP_FFMPEG)
        cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
        if hasattr(cv2, 'CAP_PROP_OPEN_TIMEOUT_MSEC'):
            cap.set(cv2.CAP_PROP_OPEN_TIMEOUT_MSEC, 10_000)
        if hasattr(cv2, 'CAP_PROP_READ_TIMEOUT_MSEC'):
            cap.set(cv2.CAP_PROP_READ_TIMEOUT_MSEC, 10_000)
        if cap.isOpened():
            w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
            h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
            fps = cap.get(cv2.CAP_PROP_FPS)
            logger.info('Camera %s opened: %dx%d @ %.1f fps', self.camera_id, w, h, fps)
            self._flush_until_stable(cap)
        else:
            logger.error('Camera %s: could not open %s', self.camera_id, self.rtsp_url)
        return cap
