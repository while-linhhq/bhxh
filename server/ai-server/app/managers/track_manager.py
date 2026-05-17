"""Global track lifecycle manager.

Responsibilities:
- Assign a stable global_track_id across cameras (Re-ID)
- Vote-based identity resolution (employee or stranger)
- Publish check-in / stranger events to Redis channels
"""
import json
import logging
import time
from collections import Counter
from dataclasses import dataclass, field
from typing import Optional
from uuid import uuid4

import numpy as np

from app.core import app_settings_overrides as app_db
from app.core.config import settings
from app.pipeline.reid import cosine_similarity
from app.storage import redis_client

logger = logging.getLogger(__name__)

CHECKIN_CHANNEL = 'checkin_event'
STRANGER_CHANNEL = 'stranger_alert'


@dataclass
class TrackEvent:
    camera_id: str
    local_track_id: int
    bbox: list[float]
    timestamp: float
    appearance_vec: Optional[list[float]] = None
    face_embeddings: list[list[float]] = field(default_factory=list)
    frame: Optional[object] = None  # numpy array — avoid typing import cycle


class TrackManager:
    def __init__(self) -> None:
        self._r = redis_client.get_sync_redis()

    # ------------------------------------------------------------------ #
    # Public API
    # ------------------------------------------------------------------ #

    def process(self, event: TrackEvent) -> tuple[str, dict | None]:
        """Main entry point: resolve global ID, update identity votes.

        Returns (global_id, identity_event) where identity_event is
        {'type': str, 'id': str} when identity was just confirmed this call,
        or None if identity was already known or still unresolved.
        """
        global_id = self._resolve_global_id(event)
        identity_event: dict | None = None

        for embedding in event.face_embeddings:
            ev = self._vote_identity(global_id, embedding)
            if ev is not None and identity_event is None:
                identity_event = ev

        self._r.sadd(f'cam:{event.camera_id}:active_tracks', global_id)
        return global_id, identity_event

    def on_track_lost(self, global_id: str, camera_id: str) -> None:
        """Called when ByteTrack loses a track ID."""
        self._r.hset(f'track:{global_id}', 'status', 'lost')
        self._r.zadd('lost_tracks', {global_id: time.time()})
        self._r.srem(f'cam:{camera_id}:active_tracks', global_id)
        logger.debug('Track %s lost on camera %s', global_id, camera_id)

    def get_track_info(self, global_id: str) -> dict:
        return self._r.hgetall(f'track:{global_id}')

    # ------------------------------------------------------------------ #
    # Global ID resolution
    # ------------------------------------------------------------------ #

    def _resolve_global_id(self, event: TrackEvent) -> str:
        local_key = f'local:{event.camera_id}:{event.local_track_id}'
        global_id = self._r.get(local_key)

        if global_id:
            self._r.hset(f'track:{global_id}', mapping={
                'last_camera': event.camera_id,
                'last_seen': event.timestamp,
            })
            self._r.expire(f'track:{global_id}', 3600)
            return global_id

        # Try to match against recently lost tracks (Re-ID)
        if event.appearance_vec:
            global_id = self._match_lost_track(event)

        if global_id:
            # Re-attach to existing track
            self._r.set(local_key, global_id, ex=3600)
            self._r.zrem('lost_tracks', global_id)
            self._r.hset(f'track:{global_id}', 'status', 'active')
            logger.info('Re-ID match: %s re-linked to %s', local_key, global_id)
        else:
            # Brand new person
            global_id = f'trk_{uuid4().hex[:8]}'
            self._r.set(local_key, global_id, ex=3600)
            app_vec_hex = ''
            if event.appearance_vec:
                app_vec_hex = np.array(event.appearance_vec, dtype=np.float32).tobytes().hex()

            self._r.hset(f'track:{global_id}', mapping={
                'status': 'active',
                'identity_type': 'unknown',
                'identity_id': '',
                'identity_conf': '0',
                'first_seen': event.timestamp,
                'last_camera': event.camera_id,
                'last_seen': event.timestamp,
                'appearance_vec': app_vec_hex,
            })
            self._r.expire(f'track:{global_id}', 3600)
            logger.debug('New track: %s', global_id)

        return global_id

    def _match_lost_track(self, event: TrackEvent) -> Optional[str]:
        now = event.timestamp
        timeout = app_db.runtime_int(
            'reid_timeout_seconds', settings.reid_timeout_seconds, 1, 600,
        )
        threshold = app_db.runtime_float(
            'reid_similarity_threshold', settings.reid_similarity_threshold, 0.0, 1.0,
        )

        lost_ids = self._r.zrangebyscore('lost_tracks', now - timeout, now)
        best_id: Optional[str] = None
        best_sim = threshold - 0.01

        for lost_id in lost_ids:
            stored_hex = self._r.hget(f'track:{lost_id}', 'appearance_vec')
            if not stored_hex:
                continue
            try:
                stored_vec = np.frombuffer(bytes.fromhex(stored_hex), dtype=np.float32).tolist()
                sim = cosine_similarity(event.appearance_vec, stored_vec)
                if sim > best_sim:
                    best_sim = sim
                    best_id = lost_id
            except Exception as exc:
                logger.debug('Re-ID comparison error: %s', exc)

        return best_id

    # ------------------------------------------------------------------ #
    # Identity vote system
    # ------------------------------------------------------------------ #

    def _vote_identity(self, global_id: str, face_embedding: list[float]) -> dict | None:
        # Skip if already confirmed
        current_type = self._r.hget(f'track:{global_id}', 'identity_type')
        if current_type in ('employee', 'stranger'):
            return None

        from app.storage import vector_db
        result = vector_db.search(face_embedding, top_k=1)
        if result is None:
            identity_id, score = '', 0.0
        else:
            identity_id, score = result

        vote = json.dumps({
            'identity_id': identity_id,
            'score': score,
            'ts': time.time(),
        })
        votes_key = f'identity_votes:{global_id}'
        self._r.lpush(votes_key, vote)
        self._r.ltrim(votes_key, 0, 9)  # Keep last 10 votes
        self._r.expire(votes_key, 300)

        self._evaluate_votes(global_id, votes_key)

        # Return event if identity was just confirmed this call
        new_type = self._r.hget(f'track:{global_id}', 'identity_type')
        if new_type in ('employee', 'stranger'):
            new_id = self._r.hget(f'track:{global_id}', 'identity_id') or ''
            return {'type': new_type, 'id': new_id}
        return None

    def _evaluate_votes(self, global_id: str, votes_key: str) -> None:
        raw_votes = self._r.lrange(votes_key, 0, -1)
        votes = [json.loads(v) for v in raw_votes]

        min_votes = app_db.runtime_int(
            'face_confirm_min_votes', settings.face_confirm_min_votes, 1, 50,
        )
        if len(votes) < min_votes:
            return

        threshold = app_db.runtime_float(
            'face_match_threshold', settings.face_match_threshold, 0.0, 1.0,
        )
        confirm_threshold = app_db.runtime_float(
            'face_confirm_threshold', settings.face_confirm_threshold, 0.0, 1.0,
        )

        candidates = [v for v in votes if v['score'] >= threshold and v['identity_id']]
        if not candidates:
            if len(votes) >= 10:
                self._mark_stranger(global_id)
            return

        counter: Counter = Counter(v['identity_id'] for v in candidates)
        winner_id, count = counter.most_common(1)[0]
        avg_score = float(np.mean([v['score'] for v in candidates if v['identity_id'] == winner_id]))

        if count >= min_votes and avg_score >= confirm_threshold:
            self._assign_employee(global_id, winner_id, avg_score)
        elif len(votes) >= 10 and not candidates:
            self._mark_stranger(global_id)

    def _assign_employee(self, global_id: str, employee_id: str, confidence: float) -> None:
        # Idempotent
        if self._r.hget(f'track:{global_id}', 'identity_id'):
            return

        self._r.hset(f'track:{global_id}', mapping={
            'identity_type': 'employee',
            'identity_id': employee_id,
            'identity_conf': confidence,
        })

        camera_id = self._r.hget(f'track:{global_id}', 'last_camera') or ''
        self._r.publish(CHECKIN_CHANNEL, json.dumps({
            'global_track_id': global_id,
            'identity_id': employee_id,
            'confidence': confidence,
            'camera_id': camera_id,
            'timestamp': time.time(),
        }))
        logger.info('Employee confirmed: %s → %s (conf=%.2f)', global_id, employee_id, confidence)

    def _mark_stranger(self, global_id: str) -> None:
        if self._r.hget(f'track:{global_id}', 'identity_type') == 'stranger':
            return

        stranger_id = f'STR_{global_id[-8:]}'
        self._r.hset(f'track:{global_id}', mapping={
            'identity_type': 'stranger',
            'identity_id': stranger_id,
        })
        camera_id = self._r.hget(f'track:{global_id}', 'last_camera') or ''
        self._r.publish(STRANGER_CHANNEL, json.dumps({
            'global_track_id': global_id,
            'stranger_id': stranger_id,
            'camera_id': camera_id,
            'timestamp': time.time(),
        }))
        logger.info('Stranger marked: %s → %s', global_id, stranger_id)
