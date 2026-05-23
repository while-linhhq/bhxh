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


FACE_CROP_TOP_PADDING_RATIO = 0.20
MIN_FACE_CROP_SIDE = 32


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


def crop_xyxy_with_box(
    frame: np.ndarray,
    bbox: list[float],
    *,
    padding_ratio: float = 0.02,
) -> tuple[np.ndarray | None, list[float] | None]:
    """Like ``crop_xyxy`` but also returns the clamped xyxy box used on ``frame``."""
    if frame is None or frame.size == 0:
        return None, None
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
        return None, None
    return frame[iy1:iy2, ix1:ix2].copy(), [float(ix1), float(iy1), float(ix2), float(iy2)]


def crop_body_for_face(
    raw_frame: np.ndarray,
    inf_frame: np.ndarray,
    bbox_inf: list[float],
    *,
    top_padding_ratio: float = FACE_CROP_TOP_PADDING_RATIO,
    padding_ratio: float = 0.02,
) -> tuple[np.ndarray | None, list[float] | None]:
    """Crop body from raw RTSP frame for InsightFace; expand top for head room.

    ``bbox_inf`` is in inference-frame coordinates (ByteTrack). Returns crop and
    the crop's xyxy box in raw-frame coordinates.
    """
    if raw_frame is None or raw_frame.size == 0 or inf_frame is None or inf_frame.size == 0:
        return None, None
    scaled = scale_bbox_between_frames(bbox_inf, inf_frame.shape, raw_frame.shape)
    x1, y1, x2, y2 = scaled[:4]
    bh = max(1.0, y2 - y1)
    y1 = max(0.0, y1 - bh * top_padding_ratio)
    expanded = [x1, y1, x2, y2]
    crop, box_raw = crop_xyxy_with_box(raw_frame, expanded, padding_ratio=padding_ratio)
    if crop is None or box_raw is None:
        return None, None
    ch, cw = crop.shape[:2]
    if cw < MIN_FACE_CROP_SIDE or ch < MIN_FACE_CROP_SIDE:
        return None, None
    return crop, box_raw


def offset_bbox_crop_to_inference(
    bbox_crop: list[float],
    crop_box_raw: list[float],
    raw_shape: tuple[int, ...],
    inf_shape: tuple[int, ...],
) -> list[float]:
    """Map face xyxy from body-crop space → raw frame → inference frame."""
    ox, oy = crop_box_raw[0], crop_box_raw[1]
    in_raw = [
        ox + bbox_crop[0],
        oy + bbox_crop[1],
        ox + bbox_crop[2],
        oy + bbox_crop[3],
    ]
    return scale_bbox_between_frames(in_raw, raw_shape, inf_shape)


def crop_face_on_raw(
    raw_frame: np.ndarray,
    body_crop_box_raw: list[float],
    face_bbox_in_body_crop: list[float],
    *,
    padding_ratio: float = 0.02,
) -> np.ndarray | None:
    """Face region from full raw RTSP frame (bbox from InsightFace on body crop)."""
    ox, oy = body_crop_box_raw[0], body_crop_box_raw[1]
    face_on_raw = [
        ox + face_bbox_in_body_crop[0],
        oy + face_bbox_in_body_crop[1],
        ox + face_bbox_in_body_crop[2],
        oy + face_bbox_in_body_crop[3],
    ]
    return crop_xyxy(raw_frame, face_on_raw, padding_ratio=padding_ratio)


def for_debug_preview(frame: np.ndarray) -> np.ndarray:
    """Dashboard debug stream — capped width, separate from inference resolution."""
    from app.core.config import settings

    max_w = settings.debug_preview_max_width or DEBUG_PREVIEW_MAX_WIDTH
    return resize_max_width(frame, max_w)
