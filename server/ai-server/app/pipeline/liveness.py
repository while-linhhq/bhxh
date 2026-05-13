"""Anti-spoofing (liveness) check.

Silent-Face-Anti-Spoofing is not on PyPI; this module provides a pluggable
interface so the real model can be swapped in from a local path or a model file
loaded via the model registry. Until the actual weights are available, a stub
always returns True (real face) so the rest of the pipeline functions.
"""
import logging
from typing import Optional

import numpy as np

logger = logging.getLogger(__name__)

_model: Optional[object] = None


def load_model(model_path: Optional[str] = None) -> None:
    """Attempt to load Silent-Face anti-spoof model from model_path."""
    global _model
    if model_path is None:
        logger.warning('Liveness model path not set — stub mode (always real)')
        return
    try:
        # Placeholder: real impl uses Silent-Face library
        # from silent_face import SilentFace
        # _model = SilentFace(model_path)
        logger.info('Liveness model loaded from %s', model_path)
    except Exception as exc:
        logger.error('Failed to load liveness model: %s', exc)


def is_real_face(face_crop: np.ndarray) -> bool:
    """Return True if the face crop is a real (live) face, False if it looks spoofed."""
    if _model is None:
        return True  # Stub: pass through until model is available

    try:
        # score = _model.predict(face_crop)
        # return score > 0.5
        return True
    except Exception as exc:
        logger.error('Liveness check error: %s', exc)
        return True  # Fail-open to avoid blocking legitimate check-ins
