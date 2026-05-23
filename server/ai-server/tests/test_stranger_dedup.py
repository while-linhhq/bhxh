"""Regression: same person re-entering frame must reuse one stranger_id.

Reproduces rows 4–7 (f9ffc20e, b4ec8132, b63a6f8e, f5d72feb) on 2026-05-22 — body ReID
high, face unstable; old intersection dedup split them into four strangers.
"""
from __future__ import annotations

import uuid
from typing import Optional
from unittest.mock import patch

import numpy as np
import pytest
from qdrant_client import QdrantClient
from qdrant_client.models import Filter, FieldCondition, MatchValue

from app.storage import vector_db

# Chronological order (first_seen_at asc) — same physical person, same camera.
REENTRY_STRANGER_IDS = [
    'f9ffc20e-dfa7-4dcf-bc2c-ac7f179286a5',
    'b4ec8132-3d30-476f-bc8b-fe857cc548a4',
    'b63a6f8e-f7d0-4c1a-9942-8605ba9e86f6',
    'f5d72feb-da4f-4de8-88ae-592af395daf9',
]

DEDUP_THRESHOLD = 0.55
BODY_THRESHOLD = 0.55
FACE_WEAK_BELOW = 0.4
WORK_DATE = '2026-05-22'


def _baseline_vectors(client: QdrantClient, stranger_id: str) -> tuple[list[float] | None, list[float] | None]:
    face_vec: list[float] | None = None
    body_vec: list[float] | None = None
    for collection, key in (
        (vector_db.STRANGER_FACE_COLLECTION, 'face'),
        (vector_db.STRANGER_BODY_COLLECTION, 'body'),
    ):
        res = client.scroll(
            collection_name=collection,
            scroll_filter=Filter(
                must=[FieldCondition(key='stranger_id', match=MatchValue(value=stranger_id))],
            ),
            limit=8,
            with_vectors=True,
            with_payload=True,
        )
        for pt in res[0]:
            if not pt.payload or not pt.payload.get('is_baseline'):
                continue
            vec = pt.vector
            if isinstance(vec, dict):
                continue
            if key == 'face':
                face_vec = [float(x) for x in vec]
            else:
                body_vec = [float(x) for x in vec]
    return face_vec, body_vec


def _cosine(a: list[float], b: list[float]) -> float:
    va = np.array(a, dtype=np.float32)
    vb = np.array(b, dtype=np.float32)
    denom = float(np.linalg.norm(va) * np.linalg.norm(vb))
    if denom < 1e-8:
        return 0.0
    return float(np.dot(va, vb) / denom)


def _search_registry(
    registry: dict[str, dict[str, list[float]]],
    collection: str,
    vector: list[float],
    top_k: int,
) -> list[tuple[str, float]]:
    modality = 'face' if collection == vector_db.STRANGER_FACE_COLLECTION else 'body'
    hits: list[tuple[str, float]] = []
    for sid, mods in registry.items():
        ref = mods.get(modality)
        if ref:
            hits.append((sid, _cosine(vector, ref)))
    hits.sort(key=lambda x: x[1], reverse=True)
    return hits[:top_k]


def test_dedup_weak_face_requires_body_threshold():
    parts = {'face': 0.2, 'body': 0.54}
    matches, score = vector_db._stranger_dedup_candidate_qualifies(
        parts,
        face_weak_below=FACE_WEAK_BELOW,
        dedup_threshold=DEDUP_THRESHOLD,
        body_threshold=BODY_THRESHOLD,
    )
    assert not matches
    assert score == 0.54

    parts_ok = {'face': 0.2, 'body': 0.56}
    matches_ok, _ = vector_db._stranger_dedup_candidate_qualifies(
        parts_ok,
        face_weak_below=FACE_WEAK_BELOW,
        dedup_threshold=DEDUP_THRESHOLD,
        body_threshold=BODY_THRESHOLD,
    )
    assert matches_ok


def test_dedup_strong_face_requires_avg_threshold():
    parts_fail = {'face': 0.5, 'body': 0.5}  # avg 0.5 < 0.55
    matches, score = vector_db._stranger_dedup_candidate_qualifies(
        parts_fail,
        face_weak_below=FACE_WEAK_BELOW,
        dedup_threshold=DEDUP_THRESHOLD,
        body_threshold=BODY_THRESHOLD,
    )
    assert not matches
    assert score == 0.5

    parts_ok = {'face': 0.6, 'body': 0.6}
    matches_ok, score_ok = vector_db._stranger_dedup_candidate_qualifies(
        parts_ok,
        face_weak_below=FACE_WEAK_BELOW,
        dedup_threshold=DEDUP_THRESHOLD,
        body_threshold=BODY_THRESHOLD,
    )
    assert matches_ok
    assert score_ok == 0.6


def _simulate_sequential_dedup(
    embeddings: list[tuple[list[float] | None, list[float] | None]],
    threshold: float = DEDUP_THRESHOLD,
    body_threshold: float = BODY_THRESHOLD,
) -> list[str]:
    """In-memory Qdrant: only strangers registered in earlier steps are visible."""
    registry: dict[str, dict[str, list[float]]] = {}
    assigned: list[str] = []

    def patched_search(
        collection: str, vector: list[float], top_k: int, work_date: str,
    ) -> list[tuple[str, float]]:
        return _search_registry(registry, collection, vector, top_k)

    with patch.object(vector_db, '_search_stranger_collection', side_effect=patched_search):
        for face_emb, body_emb in embeddings:
            match = vector_db.resolve_stranger_dedup(
                face_emb,
                body_emb,
                threshold,
                work_date=WORK_DATE,
                face_weak_below=FACE_WEAK_BELOW,
                body_threshold=body_threshold,
            )
            if match:
                sid = match[0]
            else:
                sid = str(uuid.uuid4())
            mods: dict[str, list[float]] = {}
            if face_emb:
                mods['face'] = face_emb
            if body_emb:
                mods['body'] = body_emb
            if mods:
                registry[sid] = mods
            assigned.append(sid)
    return assigned


@pytest.fixture(scope='module')
def qdrant() -> QdrantClient:
    return QdrantClient(url='http://localhost:6333')


@pytest.fixture(scope='module')
def reentry_embeddings(qdrant: QdrantClient) -> list[tuple[list[float] | None, list[float] | None]]:
    out: list[tuple[list[float] | None, list[float] | None]] = []
    missing: list[str] = []
    for sid in REENTRY_STRANGER_IDS:
        face_emb, body_emb = _baseline_vectors(qdrant, sid)
        if not face_emb and not body_emb:
            missing.append(sid)
        out.append((face_emb, body_emb))
    if missing:
        pytest.skip(f'No Qdrant baseline for strangers: {missing[:2]}… (run pipeline first)')
    return out


def test_resolve_stranger_dedup_links_b63_to_f9_in_live_qdrant(reentry_embeddings):
    """b63a6f8e body matches f9ffc20e; face is not in old shared top-k."""
    f9_face, f9_body = reentry_embeddings[0]
    b63_face, b63_body = reentry_embeddings[2]
    assert f9_body and b63_body
    body_sim = _cosine(b63_body, f9_body)
    assert body_sim >= DEDUP_THRESHOLD

    # Exclude self: patch scroll not needed — search won't include b63 until registered
    registry = {REENTRY_STRANGER_IDS[0]: {'face': f9_face, 'body': f9_body}}
    with patch.object(vector_db, '_search_stranger_collection', side_effect=(
        lambda coll, vec, top_k, work_date: _search_registry(registry, coll, vec, top_k)
    )):
        match = vector_db.resolve_stranger_dedup(
            b63_face,
            b63_body,
            DEDUP_THRESHOLD,
            work_date=WORK_DATE,
            face_weak_below=FACE_WEAK_BELOW,
            body_threshold=BODY_THRESHOLD,
        )
    assert match is not None
    assert match[0] == REENTRY_STRANGER_IDS[0]


def test_four_reentry_strangers_merge_to_one_id(reentry_embeddings):
    assigned = _simulate_sequential_dedup(reentry_embeddings)
    assert len(set(assigned)) == 1, f'expected one stranger_id, got {assigned}'


def test_old_intersection_would_split_four(reentry_embeddings):
    registry: dict[str, dict[str, list[float]]] = {}
    assigned: list[str] = []

    for face_emb, body_emb in reentry_embeddings:
        face_best: dict[str, float] = {}
        body_best: dict[str, float] = {}
        if face_emb:
            for sid, sc in _search_registry(registry, vector_db.STRANGER_FACE_COLLECTION, face_emb, 5):
                face_best[sid] = sc
        if body_emb:
            for sid, sc in _search_registry(registry, vector_db.STRANGER_BODY_COLLECTION, body_emb, 5):
                body_best[sid] = sc

        if face_emb and body_emb:
            shared = set(face_best) & set(body_best)
            if shared:
                best = max(shared, key=lambda s: (face_best[s] + body_best[s]) / 2)
                avg = (face_best[best] + body_best[best]) / 2
                sid = best if avg >= DEDUP_THRESHOLD else str(uuid.uuid4())
            else:
                sid = str(uuid.uuid4())
        else:
            sid = str(uuid.uuid4())

        mods: dict[str, list[float]] = {}
        if face_emb:
            mods['face'] = face_emb
        if body_emb:
            mods['body'] = body_emb
        if mods:
            registry[sid] = mods
        assigned.append(sid)

    assert len(set(assigned)) == 4
