"""Local debug artifacts for stranger detection — under app/run/{stranger_id}/.

``frame`` must be the full raw RTSP BGR frame for that inference tick (not
``for_inference`` / ``for_debug_preview`` resized streams).
"""
from __future__ import annotations

import logging
from datetime import datetime
from pathlib import Path

import cv2
import numpy as np

logger = logging.getLogger(__name__)

_RUN_ROOT = Path(__file__).resolve().parent.parent / 'run'
# Full-resolution dumps — higher than debug preview (typically quality 70).
_JPEG_PARAMS = [cv2.IMWRITE_JPEG_QUALITY, 95]


def save_stranger_run_artifacts(
    stranger_id: str,
    camera_id: str,
    timestamp: float,
    *,
    frame: np.ndarray | None = None,
    body_reid_crop: np.ndarray | None = None,
    body_face_det_crop: np.ndarray | None = None,
    face_model_crop: np.ndarray | None = None,
) -> None:
    """Persist raw frame + model input crops (OSNet body, InsightFace body+face)."""
    if (
        frame is None
        and body_reid_crop is None
        and body_face_det_crop is None
        and face_model_crop is None
    ):
        return

    out_dir = _RUN_ROOT / stranger_id
    try:
        out_dir.mkdir(parents=True, exist_ok=True)
    except OSError as exc:
        logger.warning('stranger run dump: cannot create %s: %s', out_dir, exc)
        return

    ts = datetime.fromtimestamp(timestamp).strftime('%Y%m%d_%H%M%S_%f')[:19]
    prefix = f'{ts}_{camera_id}'

    def _write(name: str, img: np.ndarray) -> None:
        if img is None or img.size == 0:
            return
        path = out_dir / f'{name}_{prefix}.jpg'
        to_save = img if img.flags['OWNDATA'] else img.copy()
        if not cv2.imwrite(str(path), to_save, _JPEG_PARAMS):
            logger.warning('stranger run dump: imwrite failed %s', path)

    try:
        if frame is not None and frame.size > 0:
            _write('frame', frame)
        if body_reid_crop is not None:
            _write('body_reid', body_reid_crop)
        if body_face_det_crop is not None:
            _write('body_face_det', body_face_det_crop)
        if face_model_crop is not None:
            _write('face_model', face_model_crop)
        logger.debug('stranger run dump saved under %s', out_dir)
    except Exception as exc:
        logger.warning('stranger run dump failed for %s: %s', stranger_id, exc)
