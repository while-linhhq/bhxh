"""Face detection + embedding via InsightFace (ArcFace R100 + RetinaFace)."""
import logging
import warnings
from dataclasses import dataclass, field
from typing import Optional

import numpy as np

# insightface → skimage SimilarityTransform.estimate — noisy FutureWarning on every face.
warnings.filterwarnings(
    'ignore',
    category=FutureWarning,
    message=r'`estimate` is deprecated',
)

logger = logging.getLogger(__name__)

_app: Optional[object] = None  # insightface FaceAnalysis app


@dataclass
class DetectedFace:
    bbox: list[float]
    embedding: list[float]
    quality: float
    crop: np.ndarray = field(repr=False, default_factory=lambda: np.array([]))


def load_model(providers: list[str] | None = None) -> None:
    global _app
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

        _app = FaceAnalysis(name='buffalo_l', providers=providers)
        _app.prepare(ctx_id=0, det_size=(640, 640))
        logger.info('InsightFace (ArcFace buffalo_l) loaded')
    except ImportError:
        logger.warning('insightface not installed — face recognition disabled')
    except Exception as exc:
        logger.error('Failed to load InsightFace: %s', exc)


def detect_and_embed(frame: np.ndarray) -> list[DetectedFace]:
    """Detect all faces in a frame and return embeddings (quality is diagnostic / tie-break only)."""
    if _app is None:
        return []

    try:
        faces = _app.get(frame)
    except Exception as exc:
        logger.error('InsightFace inference error: %s', exc)
        return []

    results = []
    for face in faces:
        quality = _face_quality(face)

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


def _face_quality(face: object) -> float:
    """Heuristic score for picking best face among several (not used to drop detections)."""
    det_score = float(getattr(face, 'det_score', 1.0))
    # Landmarks are 5 points; wider spread = better frontal alignment
    kps = getattr(face, 'kps', None)
    if kps is not None and len(kps) >= 5:
        spread = float(np.std(kps))
        alignment_score = min(spread / 30.0, 1.0)
    else:
        alignment_score = 1.0
    return det_score * 0.7 + alignment_score * 0.3
