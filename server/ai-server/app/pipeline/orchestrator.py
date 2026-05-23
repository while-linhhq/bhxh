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
    crop_body_for_face,
    crop_xyxy,
    for_inference,
    for_trace_snapshot,
    offset_bbox_crop_to_inference,
    scale_bbox_between_frames,
)
from app.pipeline import face_recognition, liveness, reid
from app.pipeline.inference import InferenceWorkerPool, model_lock
from app.pipeline.debug_preview import debug_preview
from app.pipeline.local_track_state import LocalTrackStateMachine, TrackState
from app.pipeline.tracker import CameraTracker

logger = logging.getLogger(__name__)


class Orchestrator:
    def __init__(self) -> None:
        self._capture_threads: dict[str, CameraCapture] = {}
        self._trackers: dict[str, CameraTracker] = {}
        self._queues: dict[str, queue.Queue] = {}
        self._state_machines: dict[str, LocalTrackStateMachine] = {}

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
        # (camera_id, local_track_id) → pipeline frame_count at last face recognition
        self._last_face_recog_frame: dict[tuple[str, int], int] = {}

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
        self._state_machines[camera_id] = LocalTrackStateMachine(camera_id)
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
        self._state_machines.pop(camera_id, None)
        self._inflight_per_camera.pop(camera_id, None)
        self._last_face_recog_frame = {
            k: v for k, v in self._last_face_recog_frame.items() if k[0] != camera_id
        }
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
        frame_count: int = int(result.get('frame_count', 0))
        persons: list[dict] = result.get('persons', [])
        frame = self._latest_frames.get(camera_id)
        raw = self._latest_raw_frames.get(camera_id)

        tracker = self._trackers.get(camera_id)
        if tracker is None:
            return

        # ByteTrack expects the same YOLO ``Boxes`` as the detector output (YOLO26 / Ultralytics 8.4+)
        tracked = tracker.update(result.get('yolo_boxes'), frame)

        current_ids = {t.local_track_id for t in tracked}
        bboxes = {t.local_track_id: list(t.bbox) for t in tracked if t.bbox}
        sm = self._state_machines.get(camera_id)
        if sm is None:
            return
        sm_result = sm.update(current_ids, timestamp, bboxes)
        track_states = sm_result.states

        r = self._track_manager._r
        for removed_id in sm_result.removed_ids:
            self._last_face_recog_frame.pop((camera_id, removed_id), None)
            global_id = r.get(f'local:{camera_id}:{removed_id}')
            if global_id:
                self._track_manager.on_track_lost(global_id, camera_id)
                self._run_async(self._trace_recorder.on_exit(global_id, camera_id))

        face_assignments, face_best_crops, body_face_det_crops, preview_faces = (
            self._detect_faces_on_confirmed_bodies(
                camera_id,
                tracked,
                track_states,
                frame,
                raw,
                r,
                frame_count,
            )
        )

        preview_track_meta: dict[int, dict[str, str]] = {}
        tracked_by_id = {tp.local_track_id: tp for tp in tracked}
        tracked_ids = set(tracked_by_id.keys())

        for tp in tracked:
            local_id = tp.local_track_id
            sm_info = track_states.get(local_id)
            if sm_info is None:
                continue
            state = sm_info.state

            appearance_vec = None
            for p in persons:
                if p.get('bbox') and _iou(p['bbox'], tp.bbox) > 0.5:
                    appearance_vec = p.get('appearance_vec')
                    break

            is_confirmed = state == TrackState.CONFIRMED
            event = TrackEvent(
                camera_id=camera_id,
                local_track_id=local_id,
                bbox=tp.bbox,
                timestamp=timestamp,
                appearance_vec=appearance_vec,
                face_embeddings=face_assignments.get(local_id, []) if is_confirmed else [],
                frame=None,
            )
            global_id, identity_event = self._track_manager.process(event)

            tm_info = self._track_manager.get_track_info(global_id)
            preview_track_meta[local_id] = {
                'globalId': global_id,
                'identityType': str(tm_info.get('identity_type') or 'unknown'),
                'identityId': str(tm_info.get('identity_id') or ''),
                'trackState': state.value,
            }

            if state == TrackState.CONFIRMED:
                self._apply_confirmed_side_effects(
                    camera_id=camera_id,
                    local_id=local_id,
                    bbox=tp.bbox,
                    timestamp=timestamp,
                    sm=sm,
                    sm_info=sm_info,
                    global_id=global_id,
                    identity_event=identity_event,
                    face_best_crops=face_best_crops,
                    body_face_det_crops=body_face_det_crops,
                    inf_frame=frame,
                    raw_frame=raw,
                )

        for tid, sm_info in track_states.items():
            if sm_info.state != TrackState.CONFIRMED or tid in tracked_ids:
                continue
            bbox = self._resolve_track_bbox(tid, tracked_by_id, sm_info)
            if not bbox:
                continue
            self._process_confirmed_track(
                camera_id=camera_id,
                local_id=tid,
                bbox=bbox,
                timestamp=timestamp,
                persons=persons,
                sm=sm,
                sm_info=sm_info,
                face_assignments=face_assignments,
                face_best_crops=face_best_crops,
                body_face_det_crops=body_face_det_crops,
                inf_frame=frame,
                raw_frame=raw,
                preview_track_meta=preview_track_meta,
            )

        extra_persons = self._build_confirmed_extra_persons(
            persons, track_states, tracked_by_id,
        )

        debug_preview.maybe_publish(
            camera_id,
            frame,
            timestamp,
            persons,
            preview_faces,
            tracked,
            preview_track_meta,
            extra_persons=extra_persons or None,
        )

    @staticmethod
    def _resolve_track_bbox(
        local_id: int,
        tracked_by_id: dict[int, Any],
        sm_info: Any,
    ) -> list[float] | None:
        """ByteTrack bbox when active, else last known bbox from state machine."""
        tp = tracked_by_id.get(local_id)
        if tp is not None and tp.bbox and len(tp.bbox) >= 4:
            return list(tp.bbox)
        if sm_info.last_bbox and len(sm_info.last_bbox) >= 4:
            return list(sm_info.last_bbox)
        return None

    @staticmethod
    def _yolo_covers_bbox(persons: list[dict], bbox: list[float], iou_min: float = 0.3) -> bool:
        for p in persons:
            pb = p.get('bbox')
            if pb and len(pb) >= 4 and _iou(pb, bbox) >= iou_min:
                return True
        return False

    def _build_confirmed_extra_persons(
        self,
        persons: list[dict],
        track_states: dict,
        tracked_by_id: dict[int, Any],
    ) -> list[dict]:
        """CONFIRMED tracks without a matching YOLO det — show as det-layer bbox in debug."""
        extra: list[dict] = []
        for tid, sm_info in track_states.items():
            if sm_info.state != TrackState.CONFIRMED:
                continue
            bbox = self._resolve_track_bbox(tid, tracked_by_id, sm_info)
            if not bbox or self._yolo_covers_bbox(persons, bbox):
                continue
            tp = tracked_by_id.get(tid)
            conf = float(getattr(tp, 'confidence', 0.0)) if tp else 0.0
            extra.append({
                'bbox': bbox,
                'conf': conf,
                'trackId': tid,
            })
        return extra

    def _apply_confirmed_side_effects(
        self,
        camera_id: str,
        local_id: int,
        bbox: list[float],
        timestamp: float,
        sm: LocalTrackStateMachine,
        sm_info: Any,
        global_id: str,
        identity_event: dict | None,
        face_best_crops: dict[int, object],
        body_face_det_crops: dict[int, object],
        inf_frame: Any,
        raw_frame: Any,
    ) -> None:
        body_reid_crop = self._crop_stranger_body(bbox, raw_frame=raw_frame, inf_frame=inf_frame)
        if body_reid_crop is not None:
            body_emb = reid.extract_embedding(body_reid_crop)
            if body_emb:
                self._track_manager.set_last_body_emb(global_id, body_emb)

        if not sm_info.entered:
            sm.mark_entered(local_id)
            self._run_async(self._trace_recorder.on_enter(
                global_id,
                camera_id,
                'unknown',
                '',
                for_trace_snapshot(inf_frame),
            ))

        if identity_event:
            self._run_async(self._trace_recorder.on_identity_confirmed(
                global_id,
                identity_event['type'],
                identity_event['id'],
            ))
            if identity_event['type'] == 'stranger':
                face_model_crop = face_best_crops.get(local_id)
                body_face_det_crop = body_face_det_crops.get(local_id)
                if body_face_det_crop is None and raw_frame is not None and inf_frame is not None:
                    body_face_det_crop, _ = crop_body_for_face(raw_frame, inf_frame, bbox)
                if body_reid_crop is None:
                    body_reid_crop = self._crop_stranger_body(
                        bbox, raw_frame=raw_frame, inf_frame=inf_frame,
                    )
                track_info = self._track_manager.get_track_info(global_id)
                face_emb = (
                    _hex_to_vec(track_info['last_face_emb'])
                    if track_info.get('last_face_emb') else None
                )
                body_emb = (
                    _hex_to_vec(track_info['last_body_emb'])
                    if track_info.get('last_body_emb') else None
                )
                run_frame = raw_frame.copy() if raw_frame is not None and raw_frame.size > 0 else None
                has_run_dump = (
                    run_frame is not None
                    or face_model_crop is not None
                    or body_reid_crop is not None
                    or body_face_det_crop is not None
                )
                if has_run_dump:
                    self._run_async(self._trace_recorder.save_stranger_snapshots(
                        identity_event['id'],
                        camera_id,
                        timestamp,
                        frame=run_frame,
                        face_model_crop=face_model_crop,
                        body_reid_crop=body_reid_crop,
                        body_face_det_crop=body_face_det_crop,
                        face_emb=face_emb,
                        body_emb=body_emb,
                    ))

    def _process_confirmed_track(
        self,
        camera_id: str,
        local_id: int,
        bbox: list[float],
        timestamp: float,
        persons: list[dict],
        sm: LocalTrackStateMachine,
        sm_info: Any,
        face_assignments: dict[int, list[list[float]]],
        face_best_crops: dict[int, object],
        body_face_det_crops: dict[int, object],
        inf_frame: Any,
        raw_frame: Any,
        preview_track_meta: dict[int, dict[str, str]],
    ) -> None:
        """CONFIRMED in state machine but not in ByteTrack output this frame."""
        appearance_vec = None
        for p in persons:
            if p.get('bbox') and _iou(p['bbox'], bbox) > 0.5:
                appearance_vec = p.get('appearance_vec')
                break

        event = TrackEvent(
            camera_id=camera_id,
            local_track_id=local_id,
            bbox=bbox,
            timestamp=timestamp,
            appearance_vec=appearance_vec,
            face_embeddings=face_assignments.get(local_id, []),
            frame=None,
        )
        global_id, identity_event = self._track_manager.process(event)
        tm_info = self._track_manager.get_track_info(global_id)
        preview_track_meta[local_id] = {
            'globalId': global_id,
            'identityType': str(tm_info.get('identity_type') or 'unknown'),
            'identityId': str(tm_info.get('identity_id') or ''),
            'trackState': TrackState.CONFIRMED.value,
        }
        self._apply_confirmed_side_effects(
            camera_id=camera_id,
            local_id=local_id,
            bbox=bbox,
            timestamp=timestamp,
            sm=sm,
            sm_info=sm_info,
            global_id=global_id,
            identity_event=identity_event,
            face_best_crops=face_best_crops,
            body_face_det_crops=body_face_det_crops,
            inf_frame=inf_frame,
            raw_frame=raw_frame,
        )

    def _crop_stranger_body(
        self,
        bbox: list[float],
        *,
        raw_frame: Any = None,
        inf_frame: Any = None,
        camera_id: str | None = None,
    ):
        """Body crop from raw RTSP frame; bbox is in inference-frame coordinates."""
        raw = raw_frame
        inf = inf_frame
        if raw is None and camera_id:
            raw = self._latest_raw_frames.get(camera_id)
        if inf is None and camera_id:
            inf = self._latest_frames.get(camera_id)
        if raw is None or inf is None:
            return None
        scaled = scale_bbox_between_frames(bbox, inf.shape, raw.shape)
        return crop_xyxy(raw, scaled, padding_ratio=0.02)

    def _identity_still_unknown(self, camera_id: str, local_track_id: int, redis_client) -> bool:
        """True when track has no confirmed employee/stranger identity yet."""
        global_id = redis_client.get(f'local:{camera_id}:{local_track_id}')
        if not global_id:
            return True
        identity_type = self._track_manager.get_track_info(global_id).get('identity_type') or ''
        return identity_type in ('', 'unknown')

    def _face_recognition_due(
        self,
        camera_id: str,
        local_track_id: int,
        frame_count: int,
    ) -> bool:
        """Throttle face runs per track using ``interval_face`` pipeline frames; 0 = every frame."""
        interval = app_db.runtime_int(
            'interval_face', settings.interval_face, 0, 120,
        )
        if interval <= 0:
            return True
        key = (camera_id, local_track_id)
        last = self._last_face_recog_frame.get(key)
        if last is None:
            return True
        return (frame_count - last) >= interval

    def _mark_face_recognition_attempt(
        self,
        camera_id: str,
        local_track_id: int,
        frame_count: int,
    ) -> None:
        self._last_face_recog_frame[(camera_id, local_track_id)] = frame_count

    def _detect_faces_on_confirmed_bodies(
        self,
        camera_id: str,
        tracked: list,
        track_states: dict,
        inf_frame,
        raw_frame,
        redis_client,
        frame_count: int,
    ) -> tuple[dict[int, list[list[float]]], dict[int, object], dict[int, object], list[dict]]:
        """InsightFace per CONFIRMED body crop; 1 crop → 1 track, skip known identities."""
        face_assignments: dict[int, list[list[float]]] = {}
        face_best_crops: dict[int, object] = {}
        body_face_det_crops: dict[int, object] = {}
        preview_faces: list[dict] = []

        if inf_frame is None or inf_frame.size == 0 or raw_frame is None or raw_frame.size == 0:
            return face_assignments, face_best_crops, body_face_det_crops, preview_faces

        tracked_by_id = {tp.local_track_id: tp for tp in tracked}
        for tid, sm_info in track_states.items():
            if sm_info.state != TrackState.CONFIRMED:
                continue
            if not self._identity_still_unknown(camera_id, tid, redis_client):
                continue
            if not self._face_recognition_due(camera_id, tid, frame_count):
                continue
            bbox = self._resolve_track_bbox(tid, tracked_by_id, sm_info)
            if not bbox:
                continue

            body_crop, crop_box_raw = crop_body_for_face(raw_frame, inf_frame, bbox)
            if body_crop is None or crop_box_raw is None:
                continue

            self._mark_face_recognition_attempt(camera_id, tid, frame_count)

            best_det = None
            with model_lock:
                try:
                    detected = face_recognition.detect_and_embed(body_crop)
                except Exception as exc:
                    logger.error(
                        'Face detect on body crop failed cam=%s track=%s: %s',
                        camera_id, tid, exc,
                    )
                    continue

            for det in detected:
                if not liveness.is_real_face(det.crop):
                    continue
                if best_det is None or det.quality > best_det.quality:
                    best_det = det

            if best_det is None:
                continue

            face_assignments[tid] = [best_det.embedding]
            face_best_crops[tid] = best_det.crop
            body_face_det_crops[tid] = body_crop
            bbox_inf = offset_bbox_crop_to_inference(
                best_det.bbox,
                crop_box_raw,
                raw_frame.shape,
                inf_frame.shape,
            )
            preview_faces.append({
                'bbox': bbox_inf,
                'embedding': best_det.embedding,
                'quality': best_det.quality,
                'trackId': tid,
            })

        return face_assignments, face_best_crops, body_face_det_crops, preview_faces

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
