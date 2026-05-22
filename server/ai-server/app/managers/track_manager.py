"""Global track lifecycle manager.

Responsibilities
----------------
1. Assign a stable global_track_id across cameras using two complementary
   mechanisms:
   a) Appearance ReID (OSNet cosine similarity) — existing behaviour.
   b) **Spatial-Temporal Handoff** — when an employee is confirmed on
      camera A, a short-lived Redis token is written for each adjacent
      camera (from the topology config).  A new detection on an adjacent
      camera consumes the token and inherits the identity without needing
      face re-recognition.

2. Skeleton-augmented ReID for uniform workers:
   - Vertical body-proportion features (torso/height, leg/height) are
     camera-angle invariant and are combined with OSNet appearance
     embeddings.
   - Combined score = 0.4 * appearance_sim + 0.6 * skeleton_sim when
     both are available; falls back to appearance-only otherwise.
   - Combined threshold (0.50) is lower than appearance-only (0.75)
     because body proportions are less discriminative than textures.

3. Vote-based identity resolution (employee / stranger).
4. Publish check-in / stranger events to Redis channels.
"""
from __future__ import annotations

import json
import logging
import time
import uuid
from collections import Counter
from dataclasses import dataclass, field
from typing import Optional
from uuid import uuid4

import numpy as np

from app.core import app_settings_overrides as app_db
from app.core.config import settings
from app.pipeline import skeleton as skeleton_mod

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
    skeleton_vec: Optional[list[float]] = None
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

        Returns
        -------
        (global_id, identity_event)
            identity_event is {'type': str, 'id': str} when identity was
            just confirmed this call, or None otherwise.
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

    def set_last_body_emb(self, global_id: str, body_emb: list[float]) -> None:
        """Latest OSNet embedding from raw-frame body crop (stranger dedup)."""
        self._r.hset(f'track:{global_id}', 'last_body_emb', _vec_to_hex(body_emb))

    # ------------------------------------------------------------------ #
    # Global ID resolution
    # ------------------------------------------------------------------ #

    def _resolve_global_id(self, event: TrackEvent) -> str:
        local_key = f'local:{event.camera_id}:{event.local_track_id}'
        global_id = self._r.get(local_key)

        if global_id:
            # Known track — refresh timestamps and skeleton
            updates: dict = {
                'last_camera': event.camera_id,
                'last_seen': event.timestamp,
            }
            if event.appearance_vec:
                updates['appearance_vec'] = _vec_to_hex(event.appearance_vec)
            if event.skeleton_vec:
                updates['skeleton_vec'] = _vec_to_hex(event.skeleton_vec)
            self._r.hset(f'track:{global_id}', mapping=updates)
            self._r.expire(f'track:{global_id}', 3600)
            return global_id

        # --- Try appearance-based ReID first ---
        if event.appearance_vec:
            global_id = self._match_lost_track(event)

        # --- Try spatial-temporal handoff if ReID failed ---
        if not global_id:
            global_id = self._consume_handoff(event)

        if global_id:
            # Re-attach local track to existing global_id
            self._r.set(local_key, global_id, ex=3600)
            self._r.zrem('lost_tracks', global_id)
            updates = {
                'status': 'active',
                'last_camera': event.camera_id,
                'last_seen': event.timestamp,
            }
            if event.skeleton_vec:
                updates['skeleton_vec'] = _vec_to_hex(event.skeleton_vec)
            self._r.hset(f'track:{global_id}', mapping=updates)
            logger.info('Track re-linked: %s → %s', local_key, global_id)
        else:
            # Brand-new person
            global_id = f'trk_{uuid4().hex[:8]}'
            self._r.set(local_key, global_id, ex=3600)
            self._r.hset(f'track:{global_id}', mapping={
                'status': 'active',
                'identity_type': 'unknown',
                'identity_id': '',
                'identity_conf': '0',
                'first_seen': event.timestamp,
                'last_camera': event.camera_id,
                'last_seen': event.timestamp,
                'appearance_vec': _vec_to_hex(event.appearance_vec),
                'skeleton_vec': _vec_to_hex(event.skeleton_vec),
            })
            self._r.expire(f'track:{global_id}', 3600)
            logger.debug('New track: %s', global_id)

        return global_id

    def _match_lost_track(self, event: TrackEvent) -> Optional[str]:
        """Combined appearance + skeleton ReID against recently lost tracks."""
        now = event.timestamp
        timeout = app_db.runtime_int(
            'reid_timeout_seconds', settings.reid_timeout_seconds, 1, 600,
        )
        app_threshold = app_db.runtime_float(
            'reid_similarity_threshold', settings.reid_similarity_threshold, 0.0, 1.0,
        )

        lost_ids = self._r.zrangebyscore('lost_tracks', now - timeout, now)
        best_id: Optional[str] = None
        best_score = -1.0

        for lost_id in lost_ids:
            app_sim = 0.0
            stored_app_hex = self._r.hget(f'track:{lost_id}', 'appearance_vec')
            if stored_app_hex and event.appearance_vec:
                try:
                    stored_app = _hex_to_vec(stored_app_hex)
                    app_sim = cosine_similarity(event.appearance_vec, stored_app)
                except Exception:
                    pass

            skel_sim = 0.0
            stored_skel_hex = self._r.hget(f'track:{lost_id}', 'skeleton_vec')
            if stored_skel_hex and event.skeleton_vec:
                try:
                    stored_skel = _hex_to_vec(stored_skel_hex)
                    skel_sim = skeleton_mod.similarity(event.skeleton_vec, stored_skel)
                except Exception:
                    pass

            if event.skeleton_vec and skel_sim > 0:
                skel_w = app_db.runtime_float('skeleton_weight', settings.skeleton_weight, 0.0, 1.0)
                combined = (1.0 - skel_w) * app_sim + skel_w * skel_sim
                combined_thresh = app_db.runtime_float(
                    'combined_reid_threshold', settings.combined_reid_threshold, 0.0, 1.0,
                )
                passes = combined >= combined_thresh
            else:
                combined = app_sim
                passes = combined >= app_threshold

            if passes and combined > best_score:
                best_score = combined
                best_id = lost_id

        return best_id

    # ------------------------------------------------------------------ #
    # Spatial-temporal handoff
    # ------------------------------------------------------------------ #

    def _get_topology(self) -> dict:
        """Read camera adjacency map from app_settings (cached 15 s)."""
        raw = (app_db._get_map().get('camera_topology') or '{}').strip()
        try:
            return json.loads(raw)
        except Exception as exc:
            logger.warning('camera_topology JSON parse failed: %s', exc)
            return {}

    def _write_handoff_tokens(
        self,
        source_cam: str,
        global_id: str,
        employee_id: str,
        confidence: float,
    ) -> None:
        """Write per-adjacent-camera handoff tokens so the next camera can
        inherit identity without face re-recognition."""
        topology = self._get_topology()
        adjacencies = topology.get(source_cam, {})
        if not adjacencies:
            return

        # Include stored skeleton for disambiguation when multiple employees
        # transit the same adjacent camera within the time window.
        skel_hex = self._r.hget(f'track:{global_id}', 'skeleton_vec')
        skel_vec: Optional[list[float]] = None
        if skel_hex:
            try:
                skel_vec = _hex_to_vec(skel_hex)
            except Exception:
                pass

        for neighbor_cam, transit in adjacencies.items():
            max_transit = int(transit.get('max_transit_sec', 90))
            key = f'handoff:{neighbor_cam}:{global_id}'
            self._r.setex(key, max_transit, json.dumps({
                'global_id': global_id,
                'identity_id': employee_id,
                'confidence': confidence,
                'source_camera': source_cam,
                'skeleton_vec': skel_vec,
            }))

        logger.debug(
            'Handoff tokens written for %s (employee=%s) → %d neighbours',
            global_id, employee_id, len(adjacencies),
        )

    def _consume_handoff(self, event: TrackEvent) -> Optional[str]:
        """Claim a handoff token for camera_id, returning the global_id.

        When multiple tokens exist (several employees passed through the
        adjacent camera within the window), skeleton similarity is used to
        pick the best match.  Falls back to highest-confidence token.
        """
        keys = list(self._r.scan_iter(f'handoff:{event.camera_id}:*'))
        if not keys:
            return None

        candidates: list[dict] = []
        for key in keys:
            raw = self._r.get(key)
            if raw:
                try:
                    data = json.loads(raw)
                    data['_key'] = key
                    candidates.append(data)
                except Exception:
                    pass

        if not candidates:
            return None

        chosen: dict
        if len(candidates) == 1:
            chosen = candidates[0]
        elif event.skeleton_vec:
            best_sim = -1.0
            best_cand = None
            for cand in candidates:
                stored = cand.get('skeleton_vec')
                if stored:
                    sim = skeleton_mod.similarity(event.skeleton_vec, stored)
                    if sim > best_sim:
                        best_sim = sim
                        best_cand = cand
            handoff_thresh = app_db.runtime_float(
                'handoff_skeleton_threshold', settings.handoff_skeleton_threshold, 0.0, 1.0,
            )
            chosen = best_cand if (best_cand and best_sim >= handoff_thresh) else max(
                candidates, key=lambda c: c.get('confidence', 0),
            )
        else:
            chosen = max(candidates, key=lambda c: c.get('confidence', 0))

        # Consume the token (prevents double-assignment)
        self._r.delete(chosen['_key'])
        logger.info(
            'Handoff consumed on cam %s: global_id=%s employee=%s',
            event.camera_id, chosen['global_id'], chosen.get('identity_id'),
        )
        return chosen['global_id']

    # ------------------------------------------------------------------ #
    # Identity vote system
    # ------------------------------------------------------------------ #

    def _vote_identity(self, global_id: str, face_embedding: list[float]) -> dict | None:
        """Cast one face-match vote; return identity event if just confirmed."""
        current_type = self._r.hget(f'track:{global_id}', 'identity_type')
        if current_type in ('employee', 'stranger'):
            return None  # already confirmed

        from app.storage import vector_db
        result = vector_db.search(face_embedding, top_k=1)
        if result is None:
            identity_id, score = '', 0.0
        else:
            identity_id, score = result

        # Always keep the latest embedding for stranger face deduplication
        self._r.hset(f'track:{global_id}', 'last_face_emb', _vec_to_hex(face_embedding))

        vote = json.dumps({'identity_id': identity_id, 'score': score, 'ts': time.time()})
        votes_key = f'identity_votes:{global_id}'
        self._r.lpush(votes_key, vote)
        self._r.ltrim(votes_key, 0, 9)
        self._r.expire(votes_key, 300)

        self._evaluate_votes(global_id, votes_key)

        # Detect if identity was just confirmed this call
        new_type = self._r.hget(f'track:{global_id}', 'identity_type')
        if new_type in ('employee', 'stranger'):
            new_id = self._r.hget(f'track:{global_id}', 'identity_id') or ''
            return {'type': new_type, 'id': new_id}
        return None

    def _evaluate_votes(self, global_id: str, votes_key: str) -> None:
        raw_votes = self._r.lrange(votes_key, 0, -1)
        votes = [json.loads(v) for v in raw_votes]
        if not votes:
            return

        threshold = app_db.runtime_float(
            'face_match_threshold', settings.face_match_threshold, 0.0, 1.0,
        )
        # Tiered confirmation thresholds — confirm sooner when confidence is higher.
        # instant (1 vote) → fast (2 votes) → normal (3+ votes)
        instant_threshold = app_db.runtime_float(
            'face_instant_threshold', settings.face_instant_threshold, 0.0, 1.0,
        )
        fast_threshold = app_db.runtime_float(
            'face_fast_threshold', settings.face_fast_threshold, 0.0, 1.0,
        )
        confirm_threshold = app_db.runtime_float(
            'face_confirm_threshold', settings.face_confirm_threshold, 0.0, 1.0,
        )

        candidates = [v for v in votes if v['score'] >= threshold and v['identity_id']]
        if not candidates:
            stranger_need = app_db.runtime_int(
                'stranger_mark_min_votes', settings.stranger_mark_min_votes, 1, 100,
            )
            if len(votes) >= stranger_need:
                self._mark_stranger(global_id)
            return

        counter: Counter = Counter(v['identity_id'] for v in candidates)
        winner_id, count = counter.most_common(1)[0]
        avg_score = float(np.mean([v['score'] for v in candidates if v['identity_id'] == winner_id]))

        should_confirm = (
            (count >= 1 and avg_score >= instant_threshold) or
            (count >= 2 and avg_score >= fast_threshold) or
            (count >= 3 and avg_score >= confirm_threshold)
        )
        if should_confirm:
            self._assign_employee(global_id, winner_id, avg_score)

    def _assign_employee(self, global_id: str, employee_id: str, confidence: float) -> None:
        if self._r.hget(f'track:{global_id}', 'identity_type') == 'employee':
            return  # idempotent

        self._r.hset(f'track:{global_id}', mapping={
            'identity_type': 'employee',
            'identity_id': employee_id,
            'identity_conf': str(max(0.0, min(1.0, float(confidence)))),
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

        # Write handoff tokens for adjacent cameras so the employee is
        # recognised without face re-detection on the next camera
        self._write_handoff_tokens(camera_id, global_id, employee_id, confidence)

    def _mark_stranger(self, global_id: str) -> None:
        if self._r.hget(f'track:{global_id}', 'identity_type') == 'stranger':
            return  # idempotent

        from app.storage import vector_db

        dedup_threshold = app_db.runtime_float(
            'stranger_dedup_threshold', settings.stranger_dedup_threshold, 0.0, 1.0,
        )

        face_emb_hex = self._r.hget(f'track:{global_id}', 'last_face_emb')
        face_emb: list[float] | None = _hex_to_vec(face_emb_hex) if face_emb_hex else None

        body_emb_hex = self._r.hget(f'track:{global_id}', 'last_body_emb')
        body_emb: list[float] | None = _hex_to_vec(body_emb_hex) if body_emb_hex else None

        stranger_id: str | None = None
        match = vector_db.resolve_stranger_dedup(face_emb, body_emb, dedup_threshold)
        if match:
            stranger_id, avg_sim = match
            logger.info(
                'Stranger dedup: %s → reuse %s (avg_sim=%.3f, threshold=%.2f, face=%s body=%s)',
                global_id,
                stranger_id,
                avg_sim,
                dedup_threshold,
                'yes' if face_emb else 'no',
                'yes' if body_emb else 'no',
            )

        if not stranger_id:
            stranger_id = str(uuid.uuid4())

        # Qdrant reference vectors are registered in save_stranger_snapshots (paired + prune).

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


# ------------------------------------------------------------------ #
# Helpers
# ------------------------------------------------------------------ #

def _vec_to_hex(vec: Optional[list[float]]) -> str:
    if not vec:
        return ''
    return np.array(vec, dtype=np.float32).tobytes().hex()


def _hex_to_vec(hex_str: str) -> list[float]:
    return np.frombuffer(bytes.fromhex(hex_str), dtype=np.float32).tolist()
