"""Main pipeline orchestrator.

Manages camera threads, feeds frames to the inference pool,
and routes results to TrackManager + TraceRecorder.
"""
import asyncio
import logging
import queue
import threading
from typing import Any

from app.core import app_settings_overrides as app_db
from app.core.config import settings
from app.managers.track_manager import TrackEvent, TrackManager
from app.managers.trace_recorder import TraceRecorder
from app.pipeline.capture import FRAME_QUEUE_MAXSIZE, CameraCapture
from app.pipeline.inference import InferenceWorkerPool
from app.pipeline.tracker import CameraTracker

logger = logging.getLogger(__name__)


class Orchestrator:
    def __init__(self) -> None:
        self._capture_threads: dict[str, CameraCapture] = {}
        self._trackers: dict[str, CameraTracker] = {}
        self._queues: dict[str, queue.Queue] = {}
        self._prev_track_ids: dict[str, set[int]] = {}

        nw = app_db.runtime_int(
            'num_inference_workers', settings.num_inference_workers, 1, 32,
        )
        self._pool = InferenceWorkerPool(num_workers=nw)
        self._track_manager = TrackManager()
        self._trace_recorder = TraceRecorder()

        self._running = False
        self._dispatch_thread: threading.Thread | None = None
        self._loop: asyncio.AbstractEventLoop | None = None

    # ------------------------------------------------------------------ #
    # Lifecycle
    # ------------------------------------------------------------------ #

    def start(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop
        self._running = True
        self._dispatch_thread = threading.Thread(
            target=self._dispatch_loop,
            daemon=True,
            name='orchestrator-dispatch',
        )
        self._dispatch_thread.start()
        logger.info('Orchestrator started')

    def stop(self) -> None:
        self._running = False
        for camera_id in list(self._capture_threads.keys()):
            self.stop_camera(camera_id)
        self._pool.shutdown()
        logger.info('Orchestrator stopped')

    def start_camera(self, camera_id: str, rtsp_url: str) -> None:
        if camera_id in self._capture_threads:
            logger.warning('Camera %s already running', camera_id)
            return

        q: queue.Queue = queue.Queue(maxsize=FRAME_QUEUE_MAXSIZE)
        self._queues[camera_id] = q
        self._trackers[camera_id] = CameraTracker(camera_id)
        self._prev_track_ids[camera_id] = set()

        thread = CameraCapture(camera_id, rtsp_url, q)
        thread.start()
        self._capture_threads[camera_id] = thread
        logger.info('Camera %s started: %s', camera_id, rtsp_url)

    def stop_camera(self, camera_id: str) -> None:
        thread = self._capture_threads.pop(camera_id, None)
        if thread:
            thread.stop()
        self._queues.pop(camera_id, None)
        self._trackers.pop(camera_id, None)
        self._prev_track_ids.pop(camera_id, None)
        logger.info('Camera %s stopped', camera_id)

    def get_status(self) -> list[dict]:
        return [
            {'camera_id': cid, 'alive': t.is_alive()}
            for cid, t in self._capture_threads.items()
        ]

    # ------------------------------------------------------------------ #
    # Dispatch loop (blocking thread)
    # ------------------------------------------------------------------ #

    def _dispatch_loop(self) -> None:
        futures: list[Any] = []

        while self._running:
            # Drain completed futures
            done = []
            pending = []
            for fut in futures:
                if fut.done():
                    done.append(fut)
                else:
                    pending.append(fut)
            futures = pending

            for fut in done:
                try:
                    result = fut.result()
                    self._handle_result(result)
                except Exception as exc:
                    logger.error('Inference worker error: %s', exc)

            # Collect one frame from each active camera queue
            for camera_id, q in list(self._queues.items()):
                try:
                    frame_data = q.get_nowait()
                    futures.append(self._pool.submit(frame_data))
                except queue.Empty:
                    pass

            # Throttle spin to avoid busy-loop
            if not futures:
                import time
                time.sleep(0.01)

    # ------------------------------------------------------------------ #
    # Result handler
    # ------------------------------------------------------------------ #

    def _handle_result(self, result: dict) -> None:
        camera_id: str = result['camera_id']
        timestamp: float = result['timestamp']
        persons: list[dict] = result.get('persons', [])
        faces: list[dict] = result.get('faces', [])
        frame = result.get('frame')

        tracker = self._trackers.get(camera_id)
        if tracker is None:
            return

        # ByteTrack (Ultralytics 8.4+) expects the same YOLO ``Boxes`` as the detector output
        tracked = tracker.update(result.get('yolo_boxes'), frame)

        current_ids = {t.local_track_id for t in tracked}
        prev_ids = self._prev_track_ids.get(camera_id, set())

        # Detect lost tracks
        for lost_id in prev_ids - current_ids:
            # Resolve global ID from local key
            r = self._track_manager._r
            global_id = r.get(f'local:{camera_id}:{lost_id}')
            if global_id:
                self._track_manager.on_track_lost(global_id, camera_id)
                self._run_async(self._trace_recorder.on_exit(global_id, camera_id))

        self._prev_track_ids[camera_id] = current_ids

        # Assign face embeddings to nearest tracked person
        face_assignments: dict[int, list[list[float]]] = {}
        for face in faces:
            nearest_id = self._assign_face_to_person(face['bbox'], tracked)
            if nearest_id is not None:
                face_assignments.setdefault(nearest_id, []).append(face['embedding'])

        for tp in tracked:
            appearance_vec = None
            for p in persons:
                if p.get('bbox') and _iou(p['bbox'], tp.bbox) > 0.5:
                    appearance_vec = p.get('appearance_vec')
                    break

            event = TrackEvent(
                camera_id=camera_id,
                local_track_id=tp.local_track_id,
                bbox=tp.bbox,
                timestamp=timestamp,
                appearance_vec=appearance_vec,
                face_embeddings=face_assignments.get(tp.local_track_id, []),
                frame=frame,
            )
            global_id = self._track_manager.process(event)

            # New track → record entry
            if tp.local_track_id not in prev_ids:
                info = self._track_manager.get_track_info(global_id)
                self._run_async(self._trace_recorder.on_enter(
                    global_id,
                    camera_id,
                    info.get('identity_type', 'unknown'),
                    info.get('identity_id', ''),
                    frame,
                ))

    def _assign_face_to_person(
        self,
        face_bbox: list[float],
        tracked: list,
    ) -> 'int | None':
        """Find the tracked person whose bbox has highest IoU with the face bbox."""
        best_id = None
        best_iou = 0.3
        for tp in tracked:
            iou = _iou(face_bbox, tp.bbox)
            if iou > best_iou:
                best_iou = iou
                best_id = tp.local_track_id
        return best_id

    def _run_async(self, coro) -> None:
        if self._loop and self._loop.is_running():
            asyncio.run_coroutine_threadsafe(coro, self._loop)


def _iou(a: list[float], b: list[float]) -> float:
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
