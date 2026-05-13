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
from app.pipeline import face_recognition, liveness, reid

logger = logging.getLogger(__name__)

_model_lock = threading.Lock()

_yolo: Any = None


def load_yolo() -> None:
    global _yolo
    try:
        from ultralytics import YOLO
        _yolo = YOLO('yolov8n.pt')
        logger.info('YOLOv8n loaded')
    except Exception as exc:
        logger.error('YOLO load failed: %s', exc)


def load_all_models() -> None:
    """Call once at startup to warm all models."""
    load_yolo()
    face_recognition.load_model()
    reid.load_model()
    logger.info('All inference models ready')


class InferenceWorkerPool:
    def __init__(self, num_workers: int = 4) -> None:
        self.executor = ThreadPoolExecutor(max_workers=num_workers, thread_name_prefix='infer')

    def submit(self, frame_data: dict) -> Future:
        return self.executor.submit(self._process, frame_data)

    def _process(self, frame_data: dict) -> dict:
        camera_id: str = frame_data['camera_id']
        frame: np.ndarray = frame_data['frame']
        timestamp: float = frame_data['timestamp']
        frame_count: int = frame_data.get('frame_count', 0)

        body_fps = app_db.runtime_int('body_track_fps', settings.body_track_fps, 1, 120)
        face_fps = app_db.runtime_int('face_recog_fps', settings.face_recog_fps, 1, 60)
        if face_fps > body_fps:
            face_fps = body_fps
        face_interval = max(1, body_fps // face_fps)
        run_face = (frame_count % face_interval == 0)

        persons: list[dict] = []
        faces: list[dict] = []
        yolo_boxes: Any = None

        with _model_lock:
            # -- Person detection (raw boxes + confidence scores) --
            if _yolo is not None:
                try:
                    results = _yolo(frame, classes=[0], verbose=False)
                    for r in results:
                        yolo_boxes = r.boxes
                        for box in r.boxes:
                            x1, y1, x2, y2 = box.xyxy[0].tolist()
                            persons.append({
                                'bbox': [x1, y1, x2, y2],
                                'conf': float(box.conf[0]),
                            })
                except Exception as exc:
                    logger.error('YOLO inference error on %s: %s', camera_id, exc)

            # -- Face detection + embedding (every Nth frame) --
            if run_face:
                detected = face_recognition.detect_and_embed(frame)
                for det in detected:
                    if not liveness.is_real_face(det.crop):
                        continue
                    faces.append({
                        'bbox': det.bbox,
                        'embedding': det.embedding,
                        'quality': det.quality,
                    })

        # -- Appearance embeddings (CPU-friendly, outside lock) --
        appearance_results: list[dict] = []
        for p in persons:
            x1, y1, x2, y2 = [int(c) for c in p['bbox']]
            crop = frame[max(0, y1):y2, max(0, x1):x2]
            if crop.size == 0:
                continue
            app_vec = reid.extract_embedding(crop)
            appearance_results.append({
                'bbox': p['bbox'],
                'conf': p['conf'],
                'appearance_vec': app_vec,
            })

        return {
            'camera_id': camera_id,
            'timestamp': timestamp,
            'frame_count': frame_count,
            'persons': appearance_results,
            'faces': faces,
            'frame': frame,
            'yolo_boxes': yolo_boxes,
        }

    def shutdown(self) -> None:
        self.executor.shutdown(wait=False)
