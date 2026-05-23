"""Runtime tuning from shared Postgres `app_settings` (written by app-server admin UI)."""
from __future__ import annotations

import logging
import time

from sqlalchemy import bindparam, text

from app.core.config import settings
from app.db.session import engine

logger = logging.getLogger(__name__)

APP_SETTINGS_AI_KEYS = (
    'enrollment_min_images',
    'enrollment_min_embeddings',
    'num_inference_workers',
    'pipeline_fps',
    'body_track_fps',  # legacy — fallback if pipeline_fps unset
    'yolo_person_conf_threshold',
    'reid_timeout_seconds',
    'reid_similarity_threshold',
    'interval_face',
    'face_det_threshold',
    'face_match_threshold',
    'face_confirm_threshold',
    'face_instant_threshold',
    'face_fast_threshold',
    'face_confirm_min_votes',
    'stranger_mark_min_votes',
    'stranger_dedup_threshold',
    'stranger_dedup_body_threshold',
    'stranger_face_weak_below',
    'camera_topology',
    # ReID
    'max_reid_persons',
    # ByteTrack
    'bytetrack_high_thresh',
    'bytetrack_low_thresh',
    'bytetrack_new_track_thresh',
    'bytetrack_buffer',
    'bytetrack_match_thresh',
    # Local track state machine
    'local_track_min_confirm_sec',
    'local_track_max_convert_lost',
    'local_track_max_lost_sec',
    'local_track_max_tentative_sec',
)

_CACHE: dict[str, str] | None = None
_TS: float = 0.0
_TTL = 15.0


def _load_rows() -> dict[str, str]:
    stmt = text('SELECT key, value FROM app_settings WHERE key IN :keys').bindparams(
        bindparam('keys', expanding=True),
    )
    try:
        with engine.connect() as conn:
            rows = conn.execute(stmt, {'keys': list(APP_SETTINGS_AI_KEYS)}).mappings().all()
    except Exception as exc:
        logger.warning('app_settings load failed (using .env defaults): %s', exc)
        return {}
    return {str(r['key']): str(r['value']) for r in rows}


def _get_map() -> dict[str, str]:
    global _CACHE, _TS
    now = time.monotonic()
    if _CACHE is None or now - _TS > _TTL:
        _CACHE = _load_rows()
        _TS = now
    return _CACHE


def runtime_int(key: str, default: int, lo: int, hi: int) -> int:
    raw = (_get_map().get(key) or '').strip()
    if not raw:
        return default
    try:
        n = int(raw, 10)
    except ValueError:
        return default
    return max(lo, min(hi, n))


def runtime_pipeline_fps() -> int:
    """Unified capture/inference cadence (Settings UI or PIPELINE_FPS)."""
    default = settings.pipeline_fps
    m = _get_map()
    if (m.get('pipeline_fps') or '').strip():
        return runtime_int('pipeline_fps', default, 1, 120)
    if (m.get('body_track_fps') or '').strip():
        return runtime_int('body_track_fps', default, 1, 120)
    return default


def runtime_local_track() -> dict[str, float]:
    """Local track state machine thresholds (TENTATIVE / CONFIRMED / LOST / REMOVED)."""
    return {
        'min_confirm_sec': runtime_float(
            'local_track_min_confirm_sec',
            settings.local_track_min_confirm_sec,
            0.1,
            120.0,
        ),
        'max_convert_lost': runtime_float(
            'local_track_max_convert_lost',
            settings.local_track_max_convert_lost,
            0.1,
            120.0,
        ),
        'max_lost_sec': runtime_float(
            'local_track_max_lost_sec',
            settings.local_track_max_lost_sec,
            0.1,
            600.0,
        ),
        'max_tentative_sec': runtime_float(
            'local_track_max_tentative_sec',
            settings.local_track_max_tentative_sec,
            0.1,
            120.0,
        ),
    }


def runtime_bytetrack() -> dict:
    """Return current ByteTrack params from DB → .env → hardcoded default."""
    return {
        'track_high_thresh': runtime_float('bytetrack_high_thresh', settings.bytetrack_high_thresh, 0.0, 1.0),
        'track_low_thresh':  runtime_float('bytetrack_low_thresh',  settings.bytetrack_low_thresh,  0.0, 1.0),
        'new_track_thresh':  runtime_float('bytetrack_new_track_thresh', settings.bytetrack_new_track_thresh, 0.0, 1.0),
        'track_buffer':      runtime_int('bytetrack_buffer', settings.bytetrack_buffer, 1, 300),
        'match_thresh':      runtime_float('bytetrack_match_thresh', settings.bytetrack_match_thresh, 0.0, 1.0),
    }


def runtime_float(key: str, default: float, lo: float, hi: float) -> float:
    raw = (_get_map().get(key) or '').strip()
    if not raw:
        return default
    try:
        n = float(raw)
    except ValueError:
        return default
    return max(lo, min(hi, n))
