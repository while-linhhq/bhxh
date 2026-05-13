import logging
import queue
import threading
import time
from typing import Any

import cv2

logger = logging.getLogger(__name__)

FRAME_QUEUE_MAXSIZE = 2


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

        while not self._stop_event.is_set():
            ret, frame = cap.read()
            if not ret:
                logger.warning('Camera %s: read failed, reconnecting…', self.camera_id)
                time.sleep(1)
                cap.release()
                cap = self._open_cap()
                continue

            frame_count += 1
            item: dict[str, Any] = {
                'camera_id': self.camera_id,
                'frame': frame,
                'timestamp': time.time(),
                'frame_count': frame_count,
            }

            # Drop stale frame to keep queue always fresh
            if self.queue.full():
                try:
                    self.queue.get_nowait()
                except queue.Empty:
                    pass
            self.queue.put_nowait(item)

        cap.release()
        logger.info('Camera %s capture stopped', self.camera_id)

    def stop(self) -> None:
        self._stop_event.set()

    def _open_cap(self) -> cv2.VideoCapture:
        cap = cv2.VideoCapture(self.rtsp_url)
        cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
        if not cap.isOpened():
            logger.error('Camera %s: could not open %s', self.camera_id, self.rtsp_url)
        return cap
