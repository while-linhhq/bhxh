"""GPU inference worker pool.

One GPU lock ensures only one thread runs CUDA kernels at a time.
CPU pre/post-processing (crop, resize, normalization) can run in parallel.

YOLO detect (yolo26n.pt) — person boxes → ByteTrack, OSNet body crops.
Face detection runs per body crop in orchestrator (CONFIRMED tracks only).
"""
import logging
import threading
from concurrent.futures import Future, ThreadPoolExecutor
from pathlib import Path
from typing import Any

import numpy as np

from app.core import app_settings_overrides as app_db
from app.core.config import settings
from app.pipeline import face_recognition, reid
from app.pipeline.frame_utils import for_inference

logger = logging.getLogger(__name__)

_AI_SERVER_ROOT = Path(__file__).resolve().parents[2]

model_lock = threading.Lock()
_yolo_detect: Any = None
_yolo_device: str | int = 'cpu'


def _resolve_yolo_weights(spec: str) -> str:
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


def _load_yolo_model(spec: str) -> Any:
    from ultralytics import YOLO

    path = _resolve_yolo_weights(spec)
    model = YOLO(path)
    logger.info('YOLO detect loaded: spec=%s path=%s device=%s', spec, path, _yolo_device)
    return model


def _yolo_person_conf() -> float:
    return app_db.runtime_float(
        'yolo_person_conf_threshold',
        settings.yolo_person_conf_threshold,
        0.0,
        1.0,
    )


def _run_detect(frame: np.ndarray, imgsz: int) -> tuple[Any | None, list[dict]]:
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
            })
    return boxes_out, persons


def load_yolo() -> None:
    global _yolo_detect, _yolo_device
    try:
        import torch

        _yolo_device = 0 if torch.cuda.is_available() else 'cpu'
        _yolo_detect = _load_yolo_model(settings.yolo_weights_detect)
    except Exception as exc:
        logger.error('YOLO detect load failed: %s', exc)
        _yolo_detect = None


def load_all_models() -> None:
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

        yolo_boxes: Any = None
        imgsz = max(32, min(1280, settings.yolo_inference_imgsz))

        with model_lock:
            persons: list[dict] = []
            try:
                yolo_boxes, persons = _run_detect(frame, imgsz)
            except Exception as exc:
                logger.error('YOLO detect error on %s: %s', camera_id, exc)

            max_reid = app_db.runtime_int('max_reid_persons', settings.max_reid_persons, 1, 10)
            appearance_results: list[dict] = []
            for p in sorted(persons, key=lambda x: x['conf'], reverse=True)[:max_reid]:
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
            'yolo_boxes': yolo_boxes,
        }

    def shutdown(self) -> None:
        self.executor.shutdown(wait=False)
