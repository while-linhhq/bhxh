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


def scale_bbox_between_frames(
    bbox: list[float],
    from_shape: tuple[int, ...],
    to_shape: tuple[int, ...],
) -> list[float]:
    """Map xyxy bbox from one frame size to another (e.g. inference → raw RTSP)."""
    fh, fw = from_shape[:2]
    th, tw = to_shape[:2]
    if fw <= 0 or fh <= 0 or (fw == tw and fh == th):
        return bbox[:4]
    sx = tw / fw
    sy = th / fh
    x1, y1, x2, y2 = bbox[:4]
    return [x1 * sx, y1 * sy, x2 * sx, y2 * sy]


def crop_xyxy(
    frame: np.ndarray,
    bbox: list[float],
    *,
    padding_ratio: float = 0.02,
) -> np.ndarray | None:
    """Crop body (or any) region from BGR frame; optional fractional padding."""
    if frame is None or frame.size == 0:
        return None
    h, w = frame.shape[:2]
    x1, y1, x2, y2 = bbox[:4]
    bw = max(1.0, x2 - x1)
    bh = max(1.0, y2 - y1)
    pad_x = bw * padding_ratio
    pad_y = bh * padding_ratio
    ix1 = max(0, int(x1 - pad_x))
    iy1 = max(0, int(y1 - pad_y))
    ix2 = min(w, int(x2 + pad_x))
    iy2 = min(h, int(y2 + pad_y))
    if ix2 <= ix1 or iy2 <= iy1:
        return None
    return frame[iy1:iy2, ix1:ix2].copy()


def for_debug_preview(frame: np.ndarray) -> np.ndarray:
    """Dashboard debug stream — capped width, separate from inference resolution."""
    from app.core.config import settings

    max_w = settings.debug_preview_max_width or DEBUG_PREVIEW_MAX_WIDTH
    return resize_max_width(frame, max_w)
