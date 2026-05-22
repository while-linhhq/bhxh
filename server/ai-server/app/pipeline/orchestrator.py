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
from app.managers.track_manager import TrackEvent, TrackManager, _hex_to_vec
from app.managers.trace_recorder import TraceRecorder
from app.pipeline.camera_metrics import metrics
from app.pipeline.capture import FRAME_QUEUE_MAXSIZE, CameraCapture
from app.pipeline.frame_utils import (
    crop_xyxy,
    for_inference,
    for_trace_snapshot,
    scale_bbox_between_frames,
)
from app.pipeline import reid
from app.pipeline.inference import InferenceWorkerPool
from app.pipeline.debug_preview import debug_preview
from app.pipeline.tracker import CameraTracker

logger = logging.getLogger(__name__)


class Orchestrator:
    def __init__(self) -> None:
        self._capture_threads: dict[str, CameraCapture] = {}
        self._trackers: dict[str, CameraTracker] = {}
        self._queues: dict[str, queue.Queue] = {}
        self._prev_track_ids: dict[str, set[int]] = {}

        nw = app_db.runtime_int(
            'num_inference_workers', settings.num_inference_workers, 1, 2,
        )
        self._num_workers = nw
        # One GPU job at a time — parallel workers only duplicate RAM without speedup.
        self._max_inflight = 1
        self._pool = InferenceWorkerPool(num_workers=nw)
        self._latest_frames: dict[str, Any] = {}
        self._latest_raw_frames: dict[str, Any] = {}
        self._gc_counter = 0
        self._track_manager = TrackManager()
        self._trace_recorder = TraceRecorder()
        self._inflight_per_camera: dict[str, int] = {}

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
        metrics.start()
        logger.info('Orchestrator started')

    def stop(self) -> None:
        self._running = False
        for camera_id in list(self._capture_threads.keys()):
            self.stop_camera(camera_id)
        self._pool.shutdown()
        metrics.stop()
        logger.info('Orchestrator stopped')

    def start_camera(self, camera_id: str, rtsp_url: str) -> None:
        if camera_id in self._capture_threads:
            logger.warning('Camera %s already running', camera_id)
            return

        q: queue.Queue = queue.Queue(maxsize=FRAME_QUEUE_MAXSIZE)
        self._queues[camera_id] = q
        self._trackers[camera_id] = CameraTracker(camera_id)
        self._prev_track_ids[camera_id] = set()
        self._inflight_per_camera[camera_id] = 0

        metrics.register_camera(camera_id)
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
        self._inflight_per_camera.pop(camera_id, None)
        self._latest_frames.pop(camera_id, None)
        self._latest_raw_frames.pop(camera_id, None)
        debug_preview.set_enabled(camera_id, False)
        metrics.remove_camera(camera_id)
        logger.info('Camera %s stopped', camera_id)

    def get_status(self) -> list[dict]:
        status = metrics.get_status_snapshot()
        alive_map = {cid: t.is_alive() for cid, t in self._capture_threads.items()}
        for row in status:
            cid = row['camera_id']
            row['alive'] = alive_map.get(cid, False)
        return status

    # ------------------------------------------------------------------ #
    # Dispatch loop (blocking thread)
    # ------------------------------------------------------------------ #

    def _dispatch_loop(self) -> None:
        import time

        futures: list[tuple[str, Any]] = []

        while self._running:
            # Drain completed futures
            done: list[tuple[str, Any]] = []
            pending: list[tuple[str, Any]] = []
            for camera_id, fut in futures:
                if fut.done():
                    done.append((camera_id, fut))
                else:
                    pending.append((camera_id, fut))
            futures = pending

            for camera_id, fut in done:
                try:
                    result = fut.result()
                    self._handle_result(result)
                except Exception as exc:
                    logger.error('Inference worker error: %s', exc)
                finally:
                    self._dec_inflight(camera_id)
                    self._gc_counter += 1
                    if self._gc_counter % 60 == 0:
                        import gc
                        gc.collect()

            if len(futures) >= self._max_inflight:
                time.sleep(0.005)
                continue

            # At most one in-flight job per camera; respect global cap
            for camera_id, q in list(self._queues.items()):
                if len(futures) >= self._max_inflight:
                    break
                if self._inflight_per_camera.get(camera_id, 0) >= 1:
                    continue
                try:
                    frame_data = q.get_nowait()
                except queue.Empty:
                    continue
                raw = frame_data.get('frame')
                if raw is not None:
                    self._latest_raw_frames[camera_id] = raw
                    self._latest_frames[camera_id] = for_inference(raw)
                fut = self._pool.submit(frame_data)
                self._inflight_per_camera[camera_id] = (
                    self._inflight_per_camera.get(camera_id, 0) + 1
                )
                futures.append((camera_id, fut))

            if not futures:
                time.sleep(0.01)

    def _dec_inflight(self, camera_id: str) -> None:
        n = self._inflight_per_camera.get(camera_id, 0) - 1
        if n <= 0:
            self._inflight_per_camera.pop(camera_id, None)
        else:
            self._inflight_per_camera[camera_id] = n

    # ------------------------------------------------------------------ #
    # Result handler
    # ------------------------------------------------------------------ #

    def _handle_result(self, result: dict) -> None:
        camera_id: str = result['camera_id']
        metrics.record_inference(camera_id)
        timestamp: float = result['timestamp']
        persons: list[dict] = result.get('persons', [])
        faces: list[dict] = result.get('faces', [])
        frame = self._latest_frames.get(camera_id)

        tracker = self._trackers.get(camera_id)
        if tracker is None:
            return

        # ByteTrack expects the same YOLO ``Boxes`` as the detector output (YOLO26 / Ultralytics 8.4+)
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

        # Assign face embeddings (and best crop) to nearest tracked person
        face_assignments: dict[int, list[list[float]]] = {}
        face_best_crops: dict[int, object] = {}    # local_track_id → best-quality numpy crop
        face_best_quality: dict[int, float] = {}
        for face in faces:
            nearest_id = self._assign_face_to_person(face['bbox'], tracked)
            if nearest_id is not None:
                face_assignments.setdefault(nearest_id, []).append(face['embedding'])
                q = float(face.get('quality', 0))
                if q > face_best_quality.get(nearest_id, -1):
                    face_best_quality[nearest_id] = q
                    face_best_crops[nearest_id] = face.get('crop')

        preview_track_meta: dict[int, dict[str, str]] = {}

        for tp in tracked:
            appearance_vec = None
            skeleton_vec = None
            for p in persons:
                if p.get('bbox') and _iou(p['bbox'], tp.bbox) > 0.5:
                    appearance_vec = p.get('appearance_vec')
                    skeleton_vec = p.get('skeleton_vec')
                    break

            event = TrackEvent(
                camera_id=camera_id,
                local_track_id=tp.local_track_id,
                bbox=tp.bbox,
                timestamp=timestamp,
                appearance_vec=appearance_vec,
                skeleton_vec=skeleton_vec,
                face_embeddings=face_assignments.get(tp.local_track_id, []),
                frame=None,
            )
            global_id, identity_event = self._track_manager.process(event)

            body_crop = self._crop_stranger_body(camera_id, tp.bbox)
            if body_crop is not None:
                body_emb = reid.extract_embedding(body_crop)
                if body_emb:
                    self._track_manager.set_last_body_emb(global_id, body_emb)

            info = self._track_manager.get_track_info(global_id)
            preview_track_meta[tp.local_track_id] = {
                'globalId': global_id,
                'identityType': str(info.get('identity_type') or 'unknown'),
                'identityId': str(info.get('identity_id') or ''),
            }

            # New track → record entry FIRST so the DB row exists before
            # on_identity_confirmed() runs (critical for handoff-based identity).
            # Always insert with 'unknown'; on_identity_confirmed updates it.
            if tp.local_track_id not in prev_ids:
                self._run_async(self._trace_recorder.on_enter(
                    global_id,
                    camera_id,
                    'unknown',
                    '',
                    for_trace_snapshot(frame),
                ))

            if identity_event:
                self._run_async(self._trace_recorder.on_identity_confirmed(
                    global_id,
                    identity_event['type'],
                    identity_event['id'],
                ))
                if identity_event['type'] == 'stranger':
                    face_crop = face_best_crops.get(tp.local_track_id)
                    if body_crop is None:
                        body_crop = self._crop_stranger_body(camera_id, tp.bbox)
                    track_info = self._track_manager.get_track_info(global_id)
                    face_emb = _hex_to_vec(track_info['last_face_emb']) if track_info.get('last_face_emb') else None
                    body_emb = _hex_to_vec(track_info['last_body_emb']) if track_info.get('last_body_emb') else None
                    if face_crop is not None or body_crop is not None:
                        self._run_async(self._trace_recorder.save_stranger_snapshots(
                            identity_event['id'],
                            camera_id,
                            timestamp,
                            face_crop=face_crop,
                            body_crop=body_crop,
                            face_emb=face_emb,
                            body_emb=body_emb,
                        ))

        debug_preview.maybe_publish(
            camera_id,
            frame,
            timestamp,
            persons,
            faces,
            tracked,
            preview_track_meta,
        )

    def _crop_stranger_body(self, camera_id: str, bbox: list[float]):
        """Body crop from latest raw RTSP frame; bbox is in inference-frame coordinates."""
        raw = self._latest_raw_frames.get(camera_id)
        inf = self._latest_frames.get(camera_id)
        if raw is None or inf is None:
            return None
        scaled = scale_bbox_between_frames(bbox, inf.shape, raw.shape)
        return crop_xyxy(raw, scaled, padding_ratio=0.02)

    def _assign_face_to_person(
        self,
        face_bbox: list[float],
        tracked: list,
    ) -> 'int | None':
        """Assign face to the tracked person whose body contains the face center.

        Face bbox (~60×80 px) vs full-body bbox (~100×400 px) yields IoU ≈ 0.05–0.12,
        far below any useful IoU threshold. Instead we use face-center containment as
        the primary signal, with a nearest-head fallback for occlusion cases.
        """
        fx1, fy1, fx2, fy2 = face_bbox[:4]
        face_cx = (fx1 + fx2) / 2
        face_cy = (fy1 + fy2) / 2

        # Primary: face center lies inside the body bbox
        for tp in tracked:
            px1, py1, px2, py2 = tp.bbox[:4]
            if px1 <= face_cx <= px2 and py1 <= face_cy <= py2:
                return tp.local_track_id

        # Fallback: nearest person by distance from face center to head region
        # (top 15 % of bbox height avoids matching torso of a tall person behind)
        best_id = None
        best_dist = 150.0  # pixel cap — avoid assigning across people
        for tp in tracked:
            px1, py1, px2, py2 = tp.bbox[:4]
            head_cx = (px1 + px2) / 2
            head_cy = py1 + (py2 - py1) * 0.15
            dist = ((face_cx - head_cx) ** 2 + (face_cy - head_cy) ** 2) ** 0.5
            if dist < best_dist:
                best_dist = dist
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
