"""Records subject_visits and updates attendance_records in PostgreSQL.

Snapshots: bucket `snapshots` (TTL). Duplicate vào `face-training` (vĩnh viễn) cho audit/retrain.
"""
import asyncio
import io
import logging
from datetime import datetime, date
from typing import Optional

import cv2
import numpy as np

from app.storage import minio_client, redis_client
from app.storage.minio_layout import training_recognition_key
from app.storage.postgres import acquire

logger = logging.getLogger(__name__)


class TraceRecorder:
    def __init__(self) -> None:
        self._r = redis_client.get_sync_redis()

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

        identity_type = self._r.hget(f'track:{global_track_id}', 'identity_type')
        identity_id = self._r.hget(f'track:{global_track_id}', 'identity_id')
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
