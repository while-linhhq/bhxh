"""GPU inference worker pool.

One GPU lock ensures only one thread runs CUDA kernels at a time.
CPU pre/post-processing (crop, resize, normalization) can run in parallel.

Detection vs pose (dual YOLO):
  - yolo26n.pt (detect) — primary person boxes → ByteTrack, face gating, OSNet crops.
  - yolo26n-pose.pt — keypoints only, matched onto detect boxes for skeleton Re-ID.
"""
import logging
import threading
from concurrent.futures import Future, ThreadPoolExecutor
from pathlib import Path
from typing import Any

import numpy as np

from app.core import app_settings_overrides as app_db
from app.core.config import settings
from app.pipeline import face_recognition, liveness, reid, skeleton
from app.pipeline.frame_utils import for_inference

logger = logging.getLogger(__name__)

# ai-server/ (…/app/pipeline/inference.py → parents[2])
_AI_SERVER_ROOT = Path(__file__).resolve().parents[2]

_model_lock = threading.Lock()
_yolo_detect: Any = None
_yolo_pose: Any = None
_yolo_device: str | int = 'cpu'

_KPS_MATCH_IOU = 0.3


def _resolve_yolo_weights(spec: str) -> str:
    """Prefer a file under ai-server/ or an absolute path; else pass through for hub download."""
    s = spec.strip()
    if not s:
        return s
    p = Path(s)
    if p.is_file():
        return str(p.resolve())
    under_root = _AI_SERVER_ROOT / s
    if under_root.is_file():
        return str(under_root.resolve())
    return s


def _load_yolo_model(spec: str, role: str) -> Any:
    """Load weights from disk or auto-download via Ultralytics hub on first use."""
    from ultralytics import YOLO

    path = _resolve_yolo_weights(spec)
    model = YOLO(path)
    logger.info(
        'YOLO %s loaded: spec=%s path=%s device=%s',
        role,
        spec,
        path,
        _yolo_device,
    )
    return model


def _iou_xyxy(a: list[float], b: list[float]) -> float:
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


def _yolo_person_conf() -> float:
    return app_db.runtime_float(
        'yolo_person_conf_threshold',
        settings.yolo_person_conf_threshold,
        0.0,
        1.0,
    )


def _run_detect(frame: np.ndarray, imgsz: int) -> tuple[Any | None, list[dict]]:
    """Primary pipeline stage: person detection boxes (class 0)."""
    if _yolo_detect is None:
        return None, []

    boxes_out: Any = None
    persons: list[dict] = []
    conf = _yolo_person_conf()
    results = _yolo_detect(
        frame,
        classes=[0],
        verbose=False,
        imgsz=imgsz,
        device=_yolo_device,
        conf=conf,
    )
    for r in results:
        boxes_out = r.boxes
        for box in r.boxes:
            x1, y1, x2, y2 = box.xyxy[0].tolist()
            persons.append({
                'bbox': [x1, y1, x2, y2],
                'conf': float(box.conf[0]),
                'keypoints': None,
            })
    return boxes_out, persons


def _attach_pose_keypoints(frame: np.ndarray, persons: list[dict], imgsz: int) -> None:
    """Run pose model for skeleton Re-ID only; keypoints matched onto detect boxes by IoU."""
    if _yolo_pose is None or not persons:
        return

    pose_hits: list[tuple[list[float], np.ndarray]] = []
    results = _yolo_pose(
        frame,
        classes=[0],
        verbose=False,
        imgsz=imgsz,
        device=_yolo_device,
        conf=_yolo_person_conf(),
    )
    for r in results:
        kps_data = r.keypoints
        if kps_data is None:
            continue
        for i, box in enumerate(r.boxes):
            if i >= len(kps_data.data):
                break
            bbox = box.xyxy[0].tolist()
            kps = kps_data.data[i].cpu().numpy()
            pose_hits.append((bbox, kps))

    for person in persons:
        det_bbox = person['bbox']
        best_kps: np.ndarray | None = None
        best_iou = _KPS_MATCH_IOU
        for pose_bbox, kps in pose_hits:
            iou = _iou_xyxy(det_bbox, pose_bbox)
            if iou > best_iou:
                best_iou = iou
                best_kps = kps
        if best_kps is not None:
            person['keypoints'] = best_kps


def load_yolo() -> None:
    global _yolo_detect, _yolo_pose, _yolo_device
    try:
        import torch

        _yolo_device = 0 if torch.cuda.is_available() else 'cpu'
        detect_spec = settings.yolo_weights_detect
        pose_spec = settings.yolo_weights_pose

        _yolo_detect = _load_yolo_model(detect_spec, 'detect (primary)')

        try:
            _yolo_pose = _load_yolo_model(pose_spec, 'pose (Re-ID skeleton)')
        except Exception as pose_exc:
            _yolo_pose = None
            logger.warning(
                'YOLO pose weights unavailable (%s): %s — skeleton Re-ID disabled',
                pose_spec,
                pose_exc,
            )
    except Exception as exc:
        logger.error('YOLO detect load failed: %s', exc)
        _yolo_detect = None
        _yolo_pose = None


def load_all_models() -> None:
    """Call once at startup to warm all models."""
    load_yolo()
    face_recognition.load_model()
    reid.load_model()
    logger.info('All inference models ready')


class InferenceWorkerPool:
    def __init__(self, num_workers: int = 1) -> None:
        workers = max(1, min(num_workers, 2))
        self.executor = ThreadPoolExecutor(max_workers=workers, thread_name_prefix='infer')

    def submit(self, frame_data: dict) -> Future:
        return self.executor.submit(self._process, frame_data)

    def _process(self, frame_data: dict) -> dict:
        camera_id: str = frame_data['camera_id']
        frame: np.ndarray = for_inference(frame_data['frame'])
        timestamp: float = frame_data['timestamp']
        frame_count: int = frame_data.get('frame_count', 0)

        faces: list[dict] = []
        yolo_boxes: Any = None
        imgsz = max(32, min(1280, settings.yolo_inference_imgsz))

        with _model_lock:
            persons: list[dict] = []
            try:
                yolo_boxes, persons = _run_detect(frame, imgsz)
                _attach_pose_keypoints(frame, persons, imgsz)
            except Exception as exc:
                logger.error('YOLO detect error on %s: %s', camera_id, exc)

            if persons:
                detected = face_recognition.detect_and_embed(frame)
                for det in detected:
                    if not liveness.is_real_face(det.crop):
                        continue
                    faces.append({
                        'bbox': det.bbox,
                        'embedding': det.embedding,
                        'quality': det.quality,
                        'crop': det.crop,   # numpy array — used for stranger face snapshot
                    })

            max_reid = app_db.runtime_int('max_reid_persons', settings.max_reid_persons, 1, 10)
            skel_conf = app_db.runtime_float(
                'skeleton_conf_threshold', settings.skeleton_conf_threshold, 0.0, 1.0,
            )
            appearance_results: list[dict] = []
            for p in sorted(persons, key=lambda x: x['conf'], reverse=True)[:max_reid]:
                x1, y1, x2, y2 = [int(c) for c in p['bbox']]
                crop = frame[max(0, y1):y2, max(0, x1):x2]
                if crop.size == 0:
                    continue
                app_vec = reid.extract_embedding(crop)
                skel_vec = skeleton.extract(p.get('keypoints'), conf_threshold=skel_conf)
                appearance_results.append({
                    'bbox': p['bbox'],
                    'conf': p['conf'],
                    'appearance_vec': app_vec,
                    'skeleton_vec': skel_vec,
                    'keypoints': p.get('keypoints'),
                })

        return {
            'camera_id': camera_id,
            'timestamp': timestamp,
            'frame_count': frame_count,
            'persons': appearance_results,
            'faces': faces,
            'yolo_boxes': yolo_boxes,
        }

    def shutdown(self) -> None:
        self.executor.shutdown(wait=False)
