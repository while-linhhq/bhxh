"""Records subject_visits and updates attendance_records in PostgreSQL.

Snapshots: bucket `snapshots` (TTL). Duplicate vào `face-training` (vĩnh viễn) cho audit/retrain.
"""
import asyncio
import json
import logging
import time
import uuid
from datetime import datetime, date
from typing import Optional

import cv2
import numpy as np

from app.storage import minio_client, redis_client, vector_db
from app.storage.minio_layout import training_recognition_key
from app.storage.postgres import acquire
from app.utils.stranger_run_dump import save_stranger_run_artifacts

logger = logging.getLogger(__name__)

STRANGER_SNAPSHOT_CHANNEL = 'stranger_snapshot'
PRESENCE_CHANNEL = 'presence_event'


class TraceRecorder:
    def __init__(self) -> None:
        self._r = redis_client.get_sync_redis()

    def _publish_presence(
        self,
        action: str,
        *,
        visit_id: str,
        global_track_id: str,
        camera_id: str,
        identity_type: str,
        identity_id: str | None = None,
    ) -> None:
        """Notify app-server → Socket.IO clients to refresh live presence."""
        try:
            self._r.publish(
                PRESENCE_CHANNEL,
                json.dumps({
                    'action': action,
                    'visit_id': visit_id,
                    'global_track_id': global_track_id,
                    'camera_id': camera_id,
                    'identity_type': identity_type,
                    'identity_id': identity_id or '',
                    'timestamp': time.time(),
                }),
            )
        except Exception as exc:
            logger.warning('presence_event publish failed: %s', exc)

    # ------------------------------------------------------------------ #
    # Track enter / exit
    # ------------------------------------------------------------------ #

    async def on_enter(
        self,
        global_track_id: str,
        camera_id: str,
        identity_type: str,
        identity_id: str,
        frame: Optional[np.ndarray] = None,
    ) -> None:
        async with acquire() as conn:
            prev = await conn.fetchrow(
                """
                SELECT id, camera_id FROM subject_visits
                WHERE global_track_id = $1 AND exited_at IS NOT NULL
                ORDER BY exited_at DESC LIMIT 1
                """,
                global_track_id,
            )

            # Back-fill next_camera on the visit the person just left
            if prev:
                await conn.execute(
                    'UPDATE subject_visits SET next_camera = $1 WHERE id = $2',
                    camera_id,
                    prev['id'],
                )

            visit_id: str = await conn.fetchval(
                """
                INSERT INTO subject_visits
                    (global_track_id, identity_type, identity_id,
                     camera_id, entered_at, came_from_camera)
                VALUES ($1,$2,$3,$4,now(),$5)
                RETURNING id::text
                """,
                global_track_id,
                identity_type,
                identity_id or None,
                camera_id,
                prev['camera_id'] if prev else None,
            )

        # Cache active visit
        self._r.set(
            f'active_visit:{global_track_id}:{camera_id}',
            visit_id,
            ex=3600,
        )

        if frame is not None and visit_id:
            asyncio.create_task(
                self._save_snapshot(visit_id, global_track_id, identity_type, identity_id, camera_id, frame)
            )

        self._publish_presence(
            'enter',
            visit_id=visit_id,
            global_track_id=global_track_id,
            camera_id=camera_id,
            identity_type=identity_type,
            identity_id=identity_id or None,
        )

    async def on_exit(
        self,
        global_track_id: str,
        camera_id: str,
        next_camera_id: Optional[str] = None,
    ) -> None:
        visit_id = self._r.get(f'active_visit:{global_track_id}:{camera_id}')
        if not visit_id:
            return

        async with acquire() as conn:
            await conn.execute(
                """
                UPDATE subject_visits
                SET exited_at = now(), next_camera = $1
                WHERE id = $2
                """,
                next_camera_id,
                visit_id,
            )

        self._r.delete(f'active_visit:{global_track_id}:{camera_id}')

        identity_type = self._r.hget(f'track:{global_track_id}', 'identity_type') or 'unknown'
        identity_id = self._r.hget(f'track:{global_track_id}', 'identity_id')
        self._publish_presence(
            'exit',
            visit_id=visit_id,
            global_track_id=global_track_id,
            camera_id=camera_id,
            identity_type=identity_type,
            identity_id=identity_id,
        )
        if identity_type == 'employee' and identity_id:
            await self._upsert_attendance(identity_id)

    # ------------------------------------------------------------------ #
    # Snapshots
    # ------------------------------------------------------------------ #

    async def _save_snapshot(
        self,
        visit_id: str,
        track_id: str,
        identity_type: str,
        identity_id: str,
        camera_id: str,
        frame: np.ndarray,
    ) -> None:
        try:
            # Bucket `snapshots`: employees/{employeeId}/YYYY/MM/DD/{camera}_{time}.jpg
            #                    strangers/{strangerId}/YYYY/MM/DD/{camera}_{time}.jpg
            folder = 'employees' if identity_type == 'employee' else 'strangers'
            subject = (identity_id or track_id).strip()
            now = datetime.now()
            date_path = now.strftime('%Y/%m/%d')
            ts = now.strftime('%H%M%S%f')[:10]
            path = f'{folder}/{subject}/{date_path}/{camera_id}_{ts}.jpg'

            ok, buf = cv2.imencode('.jpg', frame, [cv2.IMWRITE_JPEG_QUALITY, 85])
            if not ok:
                return

            from app.core.config import settings as ai_settings
            jpeg = buf.tobytes()
            minio_client.put_object(
                ai_settings.minio_bucket_snapshots,
                path,
                jpeg,
            )
            # Audit / retrain dataset (permanent; không lifecycle auto-delete)
            train_key = training_recognition_key(
                identity_type=identity_type,
                identity_id=subject,
                camera_id=camera_id,
                ts_compact=ts,
                now=now,
            )
            minio_client.put_object(
                ai_settings.minio_bucket_face_training,
                train_key,
                jpeg,
            )

            async with acquire() as conn:
                await conn.execute(
                    'UPDATE subject_visits SET snapshot_path=$1 WHERE id=$2',
                    path,
                    visit_id,
                )
        except Exception as exc:
            logger.error('Snapshot save failed for visit %s: %s', visit_id, exc)

    async def save_stranger_snapshots(
        self,
        stranger_id: str,
        camera_id: str,
        timestamp: float,
        *,
        frame: Optional[np.ndarray] = None,
        face_model_crop: Optional[np.ndarray] = None,
        body_reid_crop: Optional[np.ndarray] = None,
        body_face_det_crop: Optional[np.ndarray] = None,
        face_emb: Optional[list[float]] = None,
        body_emb: Optional[list[float]] = None,
    ) -> None:
        """Upload face/body crops, register Qdrant reference (max 4), notify app-server."""
        minio_face = face_model_crop
        minio_body = body_reid_crop
        if frame is None and minio_face is None and minio_body is None:
            return

        save_stranger_run_artifacts(
            stranger_id,
            camera_id,
            timestamp,
            frame=frame,
            body_reid_crop=body_reid_crop,
            body_face_det_crop=body_face_det_crop,
            face_model_crop=face_model_crop,
        )

        if minio_face is None and minio_body is None:
            return

        try:
            from app.core.config import settings as ai_settings

            reference_id = str(uuid.uuid4())
            now = datetime.fromtimestamp(timestamp)
            date_path = now.strftime('%Y/%m/%d')
            ts = now.strftime('%H%M%S%f')[:10]
            base = f'strangers/{stranger_id}/references/{reference_id}'

            face_path: Optional[str] = None
            body_path: Optional[str] = None

            if minio_face is not None:
                ok, buf = cv2.imencode('.jpg', minio_face, [cv2.IMWRITE_JPEG_QUALITY, 90])
                if ok:
                    face_path = f'{base}/face_{camera_id}_{ts}.jpg'
                    jpeg = buf.tobytes()
                    minio_client.put_object(ai_settings.minio_bucket_snapshots, face_path, jpeg)
                    train_key = training_recognition_key(
                        identity_type='stranger',
                        identity_id=stranger_id,
                        camera_id=camera_id,
                        ts_compact=ts,
                        now=now,
                    )
                    minio_client.put_object(ai_settings.minio_bucket_face_training, train_key, jpeg)

            if minio_body is not None:
                ok, buf = cv2.imencode('.jpg', minio_body, [cv2.IMWRITE_JPEG_QUALITY, 90])
                if ok:
                    body_path = f'{base}/body_{camera_id}_{ts}.jpg'
                    jpeg = buf.tobytes()
                    minio_client.put_object(ai_settings.minio_bucket_snapshots, body_path, jpeg)

            if not body_path and not face_path:
                return

            work_date = vector_db.work_date_from_timestamp(timestamp)
            ref_vectors = vector_db.register_stranger_reference(
                stranger_id,
                reference_id,
                face_emb=face_emb,
                body_emb=body_emb,
                work_date=work_date,
            )

            loop = asyncio.get_event_loop()
            await loop.run_in_executor(None, lambda: redis_client.get_sync_redis().publish(
                STRANGER_SNAPSHOT_CHANNEL,
                json.dumps({
                    'stranger_id': stranger_id,
                    'reference_id': reference_id,
                    'work_date': work_date,
                    'snapshot_path': face_path,
                    'body_snapshot_path': body_path or face_path,
                    'face_snapshot_path': face_path,
                    'qdrant_face_point_id': ref_vectors.face_point_id,
                    'qdrant_body_point_id': ref_vectors.body_point_id,
                    'face_score': ref_vectors.face_score,
                    'body_score': ref_vectors.body_score,
                    'avg_score': ref_vectors.avg_score,
                    'is_baseline': ref_vectors.is_baseline,
                    'pruned_reference_ids': ref_vectors.pruned_reference_ids,
                }),
            ))
        except Exception as exc:
            logger.error('Stranger snapshot failed for %s: %s', stranger_id, exc)

    # ------------------------------------------------------------------ #
    # Identity confirmation — update visits + trigger attendance
    # ------------------------------------------------------------------ #

    async def on_identity_confirmed(
        self,
        global_track_id: str,
        identity_type: str,
        identity_id: str,
    ) -> None:
        """Update all 'unknown' visits for this track, then upsert attendance."""
        async with acquire() as conn:
            await conn.execute(
                """
                UPDATE subject_visits
                SET identity_type = $1, identity_id = $2
                WHERE global_track_id = $3 AND identity_type = 'unknown'
                """,
                identity_type,
                identity_id or None,
                global_track_id,
            )
        if identity_type == 'employee' and identity_id:
            await self._upsert_attendance(identity_id)
        self._publish_presence(
            'identity_updated',
            visit_id='',
            global_track_id=global_track_id,
            camera_id='',
            identity_type=identity_type,
            identity_id=identity_id or None,
        )
        logger.info(
            'Identity confirmed for track %s: %s/%s',
            global_track_id, identity_type, identity_id,
        )

    # ------------------------------------------------------------------ #
    # Attendance aggregation
    # ------------------------------------------------------------------ #

    async def _upsert_attendance(self, employee_id: str) -> None:
        today: date = datetime.now().date()
        try:
            async with acquire() as conn:
                await conn.execute(
                    """
                    INSERT INTO attendance_records
                        (employee_id, work_date, first_seen_at, last_seen_at,
                         first_camera, last_camera, status)
                    SELECT
                        $1, $2,
                        MIN(entered_at),
                        MAX(COALESCE(exited_at, now())),
                        (array_agg(camera_id ORDER BY entered_at ASC))[1],
                        (array_agg(camera_id ORDER BY entered_at DESC))[1],
                        'present'
                    FROM subject_visits
                    WHERE identity_id = $1
                      AND identity_type = 'employee'
                      AND entered_at::date = $2
                    ON CONFLICT (employee_id, work_date)
                    DO UPDATE SET
                        last_seen_at = EXCLUDED.last_seen_at,
                        last_camera  = EXCLUDED.last_camera,
                        total_duration_seconds = (
                            SELECT COALESCE(SUM(
                                EXTRACT(EPOCH FROM (COALESCE(sv.exited_at, now()) - sv.entered_at))
                            ), 0)::INTEGER
                            FROM subject_visits sv
                            WHERE sv.identity_id = $1
                              AND sv.identity_type = 'employee'
                              AND sv.entered_at::date = $2
                        )
                    """,
                    employee_id,
                    today,
                )
        except Exception as exc:
            logger.error('Attendance upsert failed for %s: %s', employee_id, exc)


async def close_stale_visits() -> None:
    """Close open subject_visits left by a previous server run (ghost-presence cleanup)."""
    async with acquire() as conn:
        result = await conn.execute(
            "UPDATE subject_visits SET exited_at = now() WHERE exited_at IS NULL"
        )
    logger.info('Startup ghost-visit cleanup: %s', result)
