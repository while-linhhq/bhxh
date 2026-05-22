"""Face detection + embedding via InsightFace (ArcFace R100 + RetinaFace)."""
import logging
import warnings
from dataclasses import dataclass, field
from typing import Optional

import numpy as np

from app.core import app_settings_overrides as app_db
from app.core.config import settings

# insightface → skimage SimilarityTransform.estimate — noisy FutureWarning on every face.
warnings.filterwarnings(
    'ignore',
    category=FutureWarning,
    message=r'`estimate` is deprecated',
)

logger = logging.getLogger(__name__)

_app: Optional[object] = None  # insightface FaceAnalysis app
_last_prepare_thresh: Optional[float] = None


@dataclass
class DetectedFace:
    bbox: list[float]
    embedding: list[float]
    quality: float
    crop: np.ndarray = field(repr=False, default_factory=lambda: np.array([]))


def _face_det_thresh() -> float:
    return app_db.runtime_float(
        'face_det_threshold',
        settings.face_det_threshold,
        0.0,
        1.0,
    )


def _ensure_prepared() -> None:
    """Re-apply prepare when DB threshold changes (~15s cache)."""
    global _last_prepare_thresh
    if _app is None:
        return
    thresh = _face_det_thresh()
    if _last_prepare_thresh == thresh:
        return
    _app.prepare(ctx_id=0, det_size=(640, 640), det_thresh=thresh)
    _last_prepare_thresh = thresh
    logger.info('InsightFace det_thresh updated to %.2f', thresh)


def load_model(providers: list[str] | None = None) -> None:
    global _app, _last_prepare_thresh
    try:
        import insightface
        from insightface.app import FaceAnalysis

        if providers is None:
            # EXHAUSTIVE cuDNN search spikes VRAM and can freeze the GPU on first inference.
            cuda_opts = {
                'device_id': 0,
                'cudnn_conv_algo_search': 'HEURISTIC',
            }
            providers = [
                ('CUDAExecutionProvider', cuda_opts),
                'CPUExecutionProvider',
            ]

        thresh = _face_det_thresh()
        _app = FaceAnalysis(name='buffalo_l', providers=providers)
        _app.prepare(ctx_id=0, det_size=(640, 640), det_thresh=thresh)
        _last_prepare_thresh = thresh
        logger.info('InsightFace (ArcFace buffalo_l) loaded, det_thresh=%.2f', thresh)
    except ImportError:
        logger.warning('insightface not installed — face recognition disabled')
    except Exception as exc:
        logger.error('Failed to load InsightFace: %s', exc)


def detect_and_embed(frame: np.ndarray) -> list[DetectedFace]:
    """Detect faces above face_det_threshold and return normalized embeddings."""
    if _app is None:
        return []

    _ensure_prepared()
    thresh = _face_det_thresh()

    try:
        faces = _app.get(frame)
    except Exception as exc:
        logger.error('InsightFace inference error: %s', exc)
        return []

    results = []
    for face in faces:
        det_score = float(getattr(face, 'det_score', 1.0))
        if det_score < thresh:
            continue

        quality = _face_quality(face, det_score)

        emb: np.ndarray = face.embedding
        emb = emb / (np.linalg.norm(emb) + 1e-8)

        x1, y1, x2, y2 = [int(c) for c in face.bbox]
        crop = frame[max(0, y1):y2, max(0, x1):x2]

        results.append(DetectedFace(
            bbox=face.bbox.tolist(),
            embedding=emb.tolist(),
            quality=quality,
            crop=crop,
        ))
    return results


def _face_quality(face: object, det_score: float) -> float:
    """Heuristic score for picking best face among several (not used to drop detections)."""
    kps = getattr(face, 'kps', None)
    if kps is not None and len(kps) >= 5:
        spread = float(np.std(kps))
        alignment_score = min(spread / 30.0, 1.0)
    else:
        alignment_score = 1.0
    return det_score * 0.7 + alignment_score * 0.3
