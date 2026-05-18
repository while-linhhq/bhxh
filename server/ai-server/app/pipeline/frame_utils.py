"""Frame resize helpers — inference vs dashboard preview are configured separately."""
import cv2
import numpy as np

from app.core.config import settings

TRACE_SNAPSHOT_MAX_WIDTH = 480
DEBUG_PREVIEW_MAX_WIDTH = 640


def resize_max_width(frame: np.ndarray, max_width: int) -> np.ndarray:
    h, w = frame.shape[:2]
    if max_width <= 0 or w <= max_width:
        return frame
    scale = max_width / w
    return cv2.resize(
        frame,
        (int(w * scale), int(h * scale)),
        interpolation=cv2.INTER_LINEAR,
    )


def for_inference(frame: np.ndarray) -> np.ndarray:
    """AI pipeline — 0 = full camera resolution."""
    return resize_max_width(frame, settings.inference_max_width)


def for_trace_snapshot(frame: np.ndarray | None) -> np.ndarray | None:
    if frame is None or frame.size == 0:
        return None
    return resize_max_width(frame, TRACE_SNAPSHOT_MAX_WIDTH)


def for_debug_preview(frame: np.ndarray) -> np.ndarray:
    """Dashboard debug stream — capped width, separate from inference resolution."""
    from app.core.config import settings

    max_w = settings.debug_preview_max_width or DEBUG_PREVIEW_MAX_WIDTH
    return resize_max_width(frame, max_w)
