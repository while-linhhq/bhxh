"""GPU inference worker pool.

One GPU lock ensures only one thread runs CUDA kernels at a time.
CPU pre/post-processing (crop, resize, normalization) can run in parallel.
"""
import logging
import threading
from concurrent.futures import Future, ThreadPoolExecutor
from typing import Any

import numpy as np

from app.core import app_settings_overrides as app_db
from app.core.config import settings
from app.pipeline import face_recognition, liveness, reid, skeleton
from app.pipeline.frame_utils import for_inference

logger = logging.getLogger(__name__)

_model_lock = threading.Lock()
_yolo_imgsz = 640

_yolo: Any = None
_yolo_device: str | int = 'cpu'
_yolo_has_pose: bool = False


def load_yolo() -> None:
    global _yolo, _yolo_device, _yolo_has_pose
    try:
        import torch
        from ultralytics import YOLO

        _yolo_device = 0 if torch.cuda.is_available() else 'cpu'
        try:
            _yolo = YOLO('yolov8n-pose.pt')
            _yolo_has_pose = True
            logger.info('YOLOv8n-pose loaded (device=%s) — skeleton ReID enabled', _yolo_device)
        except Exception as pose_exc:
            logger.warning('yolov8n-pose.pt not available (%s) — falling back to yolov8n.pt (no skeleton ReID)', pose_exc)
            _yolo = YOLO('yolov8n.pt')
            _yolo_has_pose = False
            logger.info('YOLOv8n loaded (device=%s)', _yolo_device)
    except Exception as exc:
        logger.error('YOLO load failed: %s', exc)


def load_all_models() -> None:
    """Call once at startup to warm all models."""
    load_yolo()
    face_recognition.load_model()
    reid.load_model()
    logger.info('All inference models ready')


class InferenceWorkerPool:
    def __init__(self, num_workers: int = 1) -> None:
        # Single worker: one GPU lock + one frame in flight — avoids RAM spikes.
        workers = max(1, min(num_workers, 2))
        self.executor = ThreadPoolExecutor(max_workers=workers, thread_name_prefix='infer')

    def submit(self, frame_data: dict) -> Future:
        return self.executor.submit(self._process, frame_data)

    def _process(self, frame_data: dict) -> dict:
        camera_id: str = frame_data['camera_id']
        frame: np.ndarray = for_inference(frame_data['frame'])
        timestamp: float = frame_data['timestamp']
        frame_count: int = frame_data.get('frame_count', 0)

        persons: list[dict] = []
        faces: list[dict] = []
        yolo_boxes: Any = None

        with _model_lock:
            # -- Person detection + optional pose keypoints --
            if _yolo is not None:
                try:
                    results = _yolo(
                        frame,
                        classes=[0],
                        verbose=False,
                        imgsz=_yolo_imgsz,
                        device=_yolo_device,
                    )
                    for r in results:
                        yolo_boxes = r.boxes
                        kps_data = r.keypoints if _yolo_has_pose else None
                        for i, box in enumerate(r.boxes):
                            x1, y1, x2, y2 = box.xyxy[0].tolist()
                            kps = None
                            if kps_data is not None and i < len(kps_data.data):
                                kps = kps_data.data[i].cpu().numpy()  # (17, 3)
                            persons.append({
                                'bbox': [x1, y1, x2, y2],
                                'conf': float(box.conf[0]),
                                'keypoints': kps,
                            })
                except Exception as exc:
                    logger.error('YOLO inference error on %s: %s', camera_id, exc)

            # -- Face on every pipeline frame that has persons (cadence = capture pipeline_fps) --
            if persons:
                quality_threshold = app_db.runtime_float(
                    'face_quality_threshold', settings.face_quality_threshold, 0.0, 1.0,
                )
                detected = face_recognition.detect_and_embed(frame, quality_threshold=quality_threshold)
                for det in detected:
                    if not liveness.is_real_face(det.crop):
                        continue
                    faces.append({
                        'bbox': det.bbox,
                        'embedding': det.embedding,
                        'quality': det.quality,
                    })

            # Re-ID + skeleton on GPU — must stay inside lock (was parallel with YOLO/InsightFace → OOM/driver reset)
            max_reid = app_db.runtime_int('max_reid_persons', settings.max_reid_persons, 1, 10)
            skel_conf = app_db.runtime_float('skeleton_conf_threshold', settings.skeleton_conf_threshold, 0.0, 1.0)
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
