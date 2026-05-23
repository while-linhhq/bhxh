"""Dashboard debug live preview — JPEG frames + detection metadata via Redis pub/sub."""
from __future__ import annotations

import base64
import json
import logging
import threading
import time
from typing import Any

import cv2
import numpy as np

from app.core import app_settings_overrides as app_db
from app.core.config import settings
from app.pipeline.frame_utils import for_debug_preview
from app.storage.redis_client import get_sync_redis

logger = logging.getLogger(__name__)

CHANNEL = 'debug_frame'


def _iou(a: list[float], b: list[float]) -> float:
    ax1, ay1, ax2, ay2 = a[:4]
    bx1, by1, bx2, by2 = b[:4]
    ix1, iy1 = max(ax1, bx1), max(ay1, by1)
    ix2, iy2 = min(ax2, bx2), min(ay2, by2)
    inter = max(0.0, ix2 - ix1) * max(0.0, iy2 - iy1)
    if inter == 0:
        return 0.0
    a_area = (ax2 - ax1) * (ay2 - ay1)
    b_area = (bx2 - bx1) * (by2 - by1)
    return inter / (a_area + b_area - inter + 1e-8)


def _intersection_xyxy(a: list[float], b: list[float]) -> list[float] | None:
    ix1, iy1 = max(a[0], b[0]), max(a[1], b[1])
    ix2, iy2 = min(a[2], b[2]), min(a[3], b[3])
    if ix2 <= ix1 or iy2 <= iy1:
        return None
    return [ix1, iy1, ix2, iy2]


def _best_track_match(
    det_bbox: list[float],
    tracked: list[Any],
) -> tuple[int | None, float, list[float] | None, list[float] | None]:
    """Best ByteTrack candidate for a YOLO det bbox (by IoU)."""
    best_id: int | None = None
    best_iou = 0.0
    best_track_bbox: list[float] | None = None
    for tp in tracked:
        tb = tp.bbox
        if not tb or len(tb) < 4:
            continue
        iou = _iou(det_bbox, tb)
        if iou > best_iou:
            best_iou = iou
            best_id = tp.local_track_id
            best_track_bbox = [float(tb[0]), float(tb[1]), float(tb[2]), float(tb[3])]
    inter = (
        _intersection_xyxy(det_bbox, best_track_bbox)
        if best_track_bbox is not None
        else None
    )
    return best_id, best_iou, best_track_bbox, inter


def _scale_bbox(bbox: list[float], sx: float, sy: float) -> list[float]:
    return [bbox[0] * sx, bbox[1] * sy, bbox[2] * sx, bbox[3] * sy]


class DebugPreviewManager:
    """Single-camera debug preview publisher (rate-limited JPEG + bbox metadata)."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._enabled_camera: str | None = None
        self._last_publish: dict[str, float] = {}

    def set_enabled(self, camera_id: str, enabled: bool) -> None:
        with self._lock:
            if enabled:
                self._enabled_camera = camera_id
                self._last_publish.pop(camera_id, None)
            elif self._enabled_camera == camera_id:
                self._enabled_camera = None
                self._last_publish.pop(camera_id, None)

    def is_enabled(self, camera_id: str) -> bool:
        with self._lock:
            return self._enabled_camera == camera_id

    def maybe_publish(
        self,
        camera_id: str,
        frame: np.ndarray | None,
        timestamp: float,
        persons: list[dict],
        faces: list[dict],
        tracked: list[Any],
        track_meta: dict[int, dict[str, str]] | None = None,
        extra_persons: list[dict] | None = None,
    ) -> None:
        if frame is None or frame.size == 0 or not self.is_enabled(camera_id):
            return

        fps = max(0.5, min(settings.debug_preview_fps, 15.0))
        min_interval = 1.0 / fps
        now = time.monotonic()
        with self._lock:
            last = self._last_publish.get(camera_id, 0.0)
            if now - last < min_interval:
                return
            self._last_publish[camera_id] = now

        preview = for_debug_preview(frame)
        h, w = preview.shape[:2]
        fh, fw = frame.shape[:2]
        sx = (w / fw) if fw else 1.0
        sy = (h / fh) if fh else 1.0
        min_conf = app_db.runtime_float(
            'yolo_person_conf_threshold',
            settings.yolo_person_conf_threshold,
            0.0,
            1.0,
        )
        iou_match_thresh = app_db.runtime_bytetrack()['match_thresh']

        ok, buf = cv2.imencode(
            '.jpg',
            preview,
            [int(cv2.IMWRITE_JPEG_QUALITY), settings.debug_preview_jpeg_quality],
        )
        if not ok:
            return

        matched_track_ids: set[int] = set()
        out_persons: list[dict] = []
        all_persons = list(persons)
        if extra_persons:
            all_persons.extend(extra_persons)

        for p in all_persons:
            bbox = p.get('bbox')
            if not bbox or len(bbox) < 4:
                continue
            conf = float(p.get('conf', 0))
            preset_tid = p.get('trackId')
            if conf < min_conf and preset_tid is None:
                continue
            bbox_inf = [float(bbox[0]), float(bbox[1]), float(bbox[2]), float(bbox[3])]
            bbox_scaled = _scale_bbox(bbox_inf, sx, sy)
            if preset_tid is not None:
                track_id = int(preset_tid)
                track_bbox_inf = None
                iou_val = 0.0
                for tp in tracked:
                    if tp.local_track_id != track_id:
                        continue
                    tb = tp.bbox
                    if tb and len(tb) >= 4:
                        track_bbox_inf = [float(tb[0]), float(tb[1]), float(tb[2]), float(tb[3])]
                        iou_val = _iou(bbox_inf, track_bbox_inf)
                    break
                inter_inf = (
                    _intersection_xyxy(bbox_inf, track_bbox_inf)
                    if track_bbox_inf is not None
                    else None
                )
            else:
                track_id, iou_val, track_bbox_inf, inter_inf = _best_track_match(
                    bbox_inf, tracked,
                )
            entry: dict = {
                'bbox': bbox_scaled,
                'conf': conf,
                'iou': round(iou_val, 4),
                'iouMatched': iou_val >= iou_match_thresh,
            }
            if track_id is not None:
                entry['trackId'] = track_id
                matched_track_ids.add(track_id)
                if inter_inf is not None:
                    entry['iouIntersection'] = _scale_bbox(inter_inf, sx, sy)
                if track_meta:
                    meta = track_meta.get(track_id)
                    if meta:
                        entry['globalId'] = meta.get('globalId', '')
                        if meta.get('identityType'):
                            entry['identityType'] = meta['identityType']
                        if meta.get('identityId'):
                            entry['identityId'] = meta['identityId']
                        if meta.get('trackState'):
                            entry['trackState'] = meta['trackState']
            out_persons.append(entry)

        out_faces: list[dict] = []
        for f in faces:
            bbox = f.get('bbox')
            if not bbox or len(bbox) < 4:
                continue
            bbox_inf = [float(bbox[0]), float(bbox[1]), float(bbox[2]), float(bbox[3])]
            face_entry: dict = {
                'bbox': _scale_bbox(bbox_inf, sx, sy),
            }
            if f.get('quality') is not None:
                face_entry['quality'] = float(f['quality'])
            if f.get('trackId') is not None:
                face_entry['trackId'] = int(f['trackId'])
            out_faces.append(face_entry)

        payload = {
            'cameraId': camera_id,
            'timestamp': timestamp,
            'width': w,
            'height': h,
            'imageBase64': base64.b64encode(buf.tobytes()).decode('ascii'),
            'iouMatchThreshold': round(iou_match_thresh, 4),
            'persons': out_persons,
            'faces': out_faces,
        }

        try:
            get_sync_redis().publish(CHANNEL, json.dumps(payload))
        except Exception as exc:
            logger.warning('debug_frame publish failed for %s: %s', camera_id, exc)


debug_preview = DebugPreviewManager()
