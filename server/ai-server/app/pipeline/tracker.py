"""Per-camera ByteTrack wrapper.

ByteTrack is bundled with Ultralytics >= 8.0. Each camera gets its own
tracker instance to avoid ID collisions across cameras.
"""
import logging
from dataclasses import dataclass
from typing import Optional

import numpy as np

logger = logging.getLogger(__name__)


@dataclass
class TrackedPerson:
    local_track_id: int
    bbox: list[float]  # [x1, y1, x2, y2]
    confidence: float


class CameraTracker:
    """Wraps Ultralytics ByteTrack. Each camera instantiates one of these."""

    def __init__(self, camera_id: str) -> None:
        self.camera_id = camera_id
        self._tracker: Optional[object] = None
        self._init_tracker()

    def _init_tracker(self) -> None:
        try:
            from ultralytics.trackers.byte_tracker import BYTETracker
            from types import SimpleNamespace

            # ByteTracker config compatible with Ultralytics 8.x
            args = SimpleNamespace(
                tracker_type='bytetrack',
                track_high_thresh=0.5,
                track_low_thresh=0.1,
                new_track_thresh=0.6,
                track_buffer=30,
                match_thresh=0.8,
                mot20=False,
            )
            self._tracker = BYTETracker(args, frame_rate=10)
            logger.info('ByteTrack initialized for camera %s', self.camera_id)
        except Exception as exc:
            logger.error('ByteTrack init failed for %s: %s', self.camera_id, exc)

    def update(self, detections: list[dict], frame_shape: tuple) -> list[TrackedPerson]:
        """Update tracker with YOLO detections and return tracked persons.

        Args:
            detections: list of {bbox: [x1,y1,x2,y2], conf: float}
            frame_shape: (height, width)
        """
        if self._tracker is None or not detections:
            return []

        try:
            h, w = frame_shape[:2]
            det_array = np.array([
                [d['bbox'][0], d['bbox'][1], d['bbox'][2], d['bbox'][3], d['conf'], 0]
                for d in detections
            ], dtype=np.float32)

            tracks = self._tracker.update(det_array, frame_shape[:2], frame_shape[:2])
            result = []
            for t in tracks:
                x1, y1, x2, y2, track_id = t[:5]
                result.append(TrackedPerson(
                    local_track_id=int(track_id),
                    bbox=[float(x1), float(y1), float(x2), float(y2)],
                    confidence=float(t[5]) if len(t) > 5 else 1.0,
                ))
            return result
        except Exception as exc:
            logger.error('ByteTrack update error for %s: %s', self.camera_id, exc)
            return []
