"""Per-camera ByteTrack wrapper.

ByteTrack is bundled with Ultralytics >= 8.0. Each camera gets its own
tracker instance to avoid ID collisions across cameras.
"""
import logging
from dataclasses import dataclass
from typing import Optional

import numpy as np

from app.core import app_settings_overrides as app_db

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

            bt = app_db.runtime_bytetrack()
            # Align with ultralytics/cfg/trackers/bytetrack.yaml (8.4+ BYTETracker(args) only — no frame_rate).
            args = SimpleNamespace(
                tracker_type='bytetrack',
                track_high_thresh=bt['track_high_thresh'],
                track_low_thresh=bt['track_low_thresh'],
                new_track_thresh=bt['new_track_thresh'],
                track_buffer=bt['track_buffer'],
                match_thresh=bt['match_thresh'],
                fuse_score=True,
            )
            self._tracker = BYTETracker(args)
            logger.info(
                'ByteTrack init for %s: high=%.2f low=%.2f new=%.2f buffer=%d match=%.2f',
                self.camera_id,
                bt['track_high_thresh'], bt['track_low_thresh'],
                bt['new_track_thresh'], bt['track_buffer'], bt['match_thresh'],
            )
        except Exception as exc:
            logger.error('ByteTrack init failed for %s: %s', self.camera_id, exc)

    def update(self, yolo_boxes: object | None, frame: np.ndarray | None) -> list[TrackedPerson]:
        """Run ByteTrack on Ultralytics ``Boxes`` from the same YOLO forward as detections.

        Ultralytics 8.4+ ``BYTETracker.update`` expects ``results`` with ``.conf`` (Boxes), not a numpy array.
        """
        if self._tracker is None or yolo_boxes is None or frame is None:
            return []

        try:
            # YOLO runs on GPU — ByteTrack/matching expects CPU tensors → numpy.
            boxes_cpu = yolo_boxes.cpu() if hasattr(yolo_boxes, 'cpu') else yolo_boxes
            tracks_np = self._tracker.update(boxes_cpu, img=frame)
            if tracks_np is None or tracks_np.size == 0:
                return []
            if tracks_np.ndim == 1:
                tracks_np = tracks_np.reshape(1, -1)
            result: list[TrackedPerson] = []
            for row in tracks_np:
                t = row.tolist()
                x1, y1, x2, y2 = float(t[0]), float(t[1]), float(t[2]), float(t[3])
                track_id = int(t[4])
                conf = float(t[5]) if len(t) > 5 else 1.0
                result.append(TrackedPerson(
                    local_track_id=track_id,
                    bbox=[x1, y1, x2, y2],
                    confidence=conf,
                ))
            return result
        except Exception as exc:
            logger.error('ByteTrack update error for %s: %s', self.camera_id, exc)
            return []
