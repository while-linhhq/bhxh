import logging
import uuid
from dataclasses import dataclass
from datetime import datetime, timezone, timedelta
from typing import Any, Optional

import numpy as np

from qdrant_client import QdrantClient
from qdrant_client.models import (
    Distance,
    VectorParams,
    PointStruct,
    Filter,
    FieldCondition,
    MatchValue,
)

from app.core.config import settings

logger = logging.getLogger(__name__)

EMBEDDING_DIM = 512  # ArcFace R100 output dim
REID_EMBEDDING_DIM = 512  # OSNet x1_0
STRANGER_FACE_COLLECTION = 'stranger_faces'
STRANGER_BODY_COLLECTION = 'stranger_bodies'
# Legacy alias
STRANGER_COLLECTION = STRANGER_FACE_COLLECTION

_client: QdrantClient | None = None


def _employee_point_id(identity_id: str) -> int:
    """Stable Qdrant point id (Python hash() is not stable across processes)."""
    return uuid.UUID(identity_id).int % (2**63)


def get_qdrant() -> QdrantClient:
    global _client
    if _client is None:
        _client = QdrantClient(url=settings.qdrant_url)
    return _client


def _vector_from_point(vec: object | None) -> Optional[list[float]]:
    if vec is None:
        return None
    if isinstance(vec, dict):
        return None
    return [float(x) for x in vec]


def init_stranger_collection() -> None:
    """Face (ArcFace) + body (OSNet) reference vectors for stranger deduplication."""
    client = get_qdrant()
    existing = {c.name for c in client.get_collections().collections}
    if STRANGER_FACE_COLLECTION not in existing:
        client.create_collection(
            collection_name=STRANGER_FACE_COLLECTION,
            vectors_config=VectorParams(size=EMBEDDING_DIM, distance=Distance.COSINE),
        )
        logger.info('Created Qdrant collection: %s', STRANGER_FACE_COLLECTION)
    if STRANGER_BODY_COLLECTION not in existing:
        client.create_collection(
            collection_name=STRANGER_BODY_COLLECTION,
            vectors_config=VectorParams(size=REID_EMBEDDING_DIM, distance=Distance.COSINE),
        )
        logger.info('Created Qdrant collection: %s', STRANGER_BODY_COLLECTION)


MAX_STRANGER_REFERENCES = 4

# Vietnam local calendar day for stranger dedup (clothing/embedding drift across days).
_VIETNAM_TZ = timezone(timedelta(hours=7))


def work_date_from_timestamp(ts: Optional[float] = None) -> str:
    """YYYY-MM-DD in Vietnam timezone — used to scope Qdrant stranger compare to one day."""
    when = datetime.fromtimestamp(ts if ts is not None else datetime.now(tz=_VIETNAM_TZ).timestamp(), tz=_VIETNAM_TZ)
    return when.strftime('%Y-%m-%d')


def _work_date_filter(work_date: str) -> list[FieldCondition]:
    return [FieldCondition(key='work_date', match=MatchValue(value=work_date))]


@dataclass
class StrangerReferenceVectors:
    reference_id: str
    stranger_id: str
    is_baseline: bool
    face_point_id: Optional[int]
    body_point_id: Optional[int]
    face_score: Optional[float]
    body_score: Optional[float]
    avg_score: Optional[float]
    pruned_reference_ids: list[str]


def _reference_point_id(reference_id: str, modality: str) -> int:
    return uuid.uuid5(uuid.NAMESPACE_URL, f'stranger-ref:{reference_id}:{modality}').int % (2**63)


def _cosine_sim(a: list[float], b: list[float]) -> float:
    va = np.array(a, dtype=np.float32)
    vb = np.array(b, dtype=np.float32)
    denom = float(np.linalg.norm(va) * np.linalg.norm(vb))
    if denom < 1e-8:
        return 0.0
    return float(np.dot(va, vb) / denom)


def _scroll_stranger_refs(
    client: QdrantClient,
    collection: str,
    stranger_id: str,
    work_date: str,
    *,
    with_vectors: bool = False,
) -> dict[str, dict[str, Any]]:
    """Group points by reference_id for a stranger on a single calendar day."""
    grouped: dict[str, dict[str, Any]] = {}
    try:
        res = client.scroll(
            collection_name=collection,
            scroll_filter=Filter(
                must=[
                    FieldCondition(key='stranger_id', match=MatchValue(value=stranger_id)),
                    *_work_date_filter(work_date),
                ],
            ),
            limit=256,
            with_payload=True,
            with_vectors=with_vectors,
        )
        for pt in res[0]:
            payload = pt.payload or {}
            ref_id = str(payload.get('reference_id', '') or '')
            if not ref_id:
                continue
            entry = grouped.setdefault(
                ref_id,
                {
                    'is_baseline': bool(payload.get('is_baseline')),
                    'avg_score': payload.get('avg_score'),
                    'face_point_id': None,
                    'body_point_id': None,
                    'face_vector': None,
                    'body_vector': None,
                },
            )
            if collection == STRANGER_FACE_COLLECTION:
                entry['face_point_id'] = int(pt.id)
                if pt.vector is not None:
                    entry['face_vector'] = _vector_from_point(pt.vector)
            else:
                entry['body_point_id'] = int(pt.id)
                if pt.vector is not None:
                    entry['body_vector'] = _vector_from_point(pt.vector)
    except Exception as exc:
        logger.warning('%s scroll failed for %s: %s', collection, stranger_id, exc)
    return grouped


def _merge_ref_groups(face_g: dict, body_g: dict) -> dict[str, dict[str, Any]]:
    merged: dict[str, dict[str, Any]] = {}
    for ref_id in set(face_g) | set(body_g):
        f = face_g.get(ref_id, {})
        b = body_g.get(ref_id, {})
        merged[ref_id] = {
            'is_baseline': bool(f.get('is_baseline') or b.get('is_baseline')),
            'avg_score': f.get('avg_score', b.get('avg_score')),
            'face_point_id': f.get('face_point_id'),
            'body_point_id': b.get('body_point_id'),
            'face_vector': f.get('face_vector'),
            'body_vector': b.get('body_vector'),
        }
    return merged


def _get_baseline_vectors(
    stranger_id: str,
    work_date: str,
) -> tuple[Optional[list[float]], Optional[list[float]]]:
    client = get_qdrant()
    face_g = _scroll_stranger_refs(
        client, STRANGER_FACE_COLLECTION, stranger_id, work_date, with_vectors=True,
    )
    body_g = _scroll_stranger_refs(
        client, STRANGER_BODY_COLLECTION, stranger_id, work_date, with_vectors=True,
    )
    merged = _merge_ref_groups(face_g, body_g)
    for entry in merged.values():
        if entry.get('is_baseline'):
            return entry.get('face_vector'), entry.get('body_vector')
    return None, None


def _delete_reference_points(client: QdrantClient, ref: dict[str, Any]) -> None:
    for collection, key in (
        (STRANGER_FACE_COLLECTION, 'face_point_id'),
        (STRANGER_BODY_COLLECTION, 'body_point_id'),
    ):
        pid = ref.get(key)
        if pid is not None:
            try:
                client.delete(collection_name=collection, points_selector=[pid])
            except Exception as exc:
                logger.warning('delete point %s in %s failed: %s', pid, collection, exc)


def prune_stranger_references(
    stranger_id: str,
    work_date: str,
    max_refs: int = MAX_STRANGER_REFERENCES,
) -> list[str]:
    """Drop non-baseline reference with lowest avg_score when over max_refs (same day only)."""
    client = get_qdrant()
    face_g = _scroll_stranger_refs(client, STRANGER_FACE_COLLECTION, stranger_id, work_date)
    body_g = _scroll_stranger_refs(client, STRANGER_BODY_COLLECTION, stranger_id, work_date)
    merged = _merge_ref_groups(face_g, body_g)
    if len(merged) <= max_refs:
        return []

    def sort_key(item: tuple[str, dict]) -> tuple[bool, float]:
        _rid, data = item
        if data.get('is_baseline'):
            return (True, float('inf'))
        avg = data.get('avg_score')
        return (False, float(avg) if avg is not None else 0.0)

    removable = sorted(merged.items(), key=sort_key, reverse=True)[max_refs:]
    removed: list[str] = []
    for ref_id, data in removable:
        if data.get('is_baseline'):
            continue
        _delete_reference_points(client, data)
        removed.append(ref_id)
    return removed


def register_stranger_reference(
    stranger_id: str,
    reference_id: str,
    *,
    face_emb: Optional[list[float]] = None,
    body_emb: Optional[list[float]] = None,
    work_date: Optional[str] = None,
) -> StrangerReferenceVectors:
    """Upsert paired face/body Qdrant points; prune to max_refs by lowest avg_score vs baseline."""
    client = get_qdrant()
    day = work_date or work_date_from_timestamp()
    baseline_face, baseline_body = _get_baseline_vectors(stranger_id, day)
    is_baseline = baseline_face is None and baseline_body is None

    face_score: Optional[float] = None
    body_score: Optional[float] = None
    if not is_baseline:
        if face_emb and baseline_face:
            face_score = _cosine_sim(face_emb, baseline_face)
        if body_emb and baseline_body:
            body_score = _cosine_sim(body_emb, baseline_body)
        parts = [s for s in (face_score, body_score) if s is not None]
        avg_score = float(np.mean(parts)) if parts else None
    else:
        avg_score = None

    face_pid: Optional[int] = None
    body_pid: Optional[int] = None
    payload_base = {
        'stranger_id': stranger_id,
        'reference_id': reference_id,
        'work_date': day,
        'is_baseline': is_baseline,
        'face_score': face_score,
        'body_score': body_score,
        'avg_score': avg_score,
    }

    if face_emb:
        face_pid = _reference_point_id(reference_id, 'face')
        client.upsert(
            collection_name=STRANGER_FACE_COLLECTION,
            points=[
                PointStruct(
                    id=face_pid,
                    vector=face_emb,
                    payload=dict(payload_base),
                ),
            ],
        )
    if body_emb:
        body_pid = _reference_point_id(reference_id, 'body')
        client.upsert(
            collection_name=STRANGER_BODY_COLLECTION,
            points=[
                PointStruct(
                    id=body_pid,
                    vector=body_emb,
                    payload=dict(payload_base),
                ),
            ],
        )

    removed = prune_stranger_references(stranger_id, day)
    if removed:
        logger.info('Stranger %s pruned references: %s', stranger_id, removed)

    return StrangerReferenceVectors(
        reference_id=reference_id,
        stranger_id=stranger_id,
        is_baseline=is_baseline,
        face_point_id=face_pid,
        body_point_id=body_pid,
        face_score=face_score,
        body_score=body_score,
        avg_score=avg_score,
        pruned_reference_ids=removed,
    )


def delete_stranger_vectors(stranger_id: str) -> int:
    """Remove all face/body Qdrant points for a stranger (after confirm / delete)."""
    client = get_qdrant()
    removed = 0
    for collection in (STRANGER_FACE_COLLECTION, STRANGER_BODY_COLLECTION):
        try:
            res = client.scroll(
                collection_name=collection,
                scroll_filter=Filter(
                    must=[FieldCondition(key='stranger_id', match=MatchValue(value=stranger_id))],
                ),
                limit=256,
                with_payload=False,
                with_vectors=False,
            )
            ids = [int(p.id) for p in res[0]]
            if ids:
                client.delete(collection_name=collection, points_selector=ids)
                removed += len(ids)
        except Exception as exc:
            logger.warning('delete_stranger_vectors %s in %s failed: %s', stranger_id, collection, exc)
    return removed


def delete_stranger_reference_points(reference_id: str) -> None:
    """Remove face+body Qdrant points for a gallery reference."""
    client = get_qdrant()
    for collection in (STRANGER_FACE_COLLECTION, STRANGER_BODY_COLLECTION):
        try:
            res = client.scroll(
                collection_name=collection,
                scroll_filter=Filter(
                    must=[FieldCondition(key='reference_id', match=MatchValue(value=reference_id))],
                ),
                limit=4,
                with_payload=False,
                with_vectors=False,
            )
            ids = [int(p.id) for p in res[0]]
            if ids:
                client.delete(collection_name=collection, points_selector=ids)
        except Exception as exc:
            logger.warning('delete_stranger_reference %s in %s failed: %s', reference_id, collection, exc)


def _search_stranger_collection(
    collection: str,
    vector: list[float],
    top_k: int,
    work_date: str,
) -> list[tuple[str, float]]:
    client = get_qdrant()
    try:
        res = client.query_points(
            collection_name=collection,
            query=vector,
            query_filter=Filter(must=_work_date_filter(work_date)),
            limit=top_k,
            with_payload=True,
        )
        out: list[tuple[str, float]] = []
        for pt in res.points:
            sid = pt.payload.get('stranger_id', '') if pt.payload else ''
            if sid:
                out.append((sid, float(pt.score)))
        return out
    except Exception as exc:
        logger.warning('%s search failed: %s', collection, exc)
        return []


def search_stranger(vector: list[float], work_date: Optional[str] = None) -> Optional[tuple[str, float]]:
    """Best face match in stranger_faces for the given calendar day."""
    day = work_date or work_date_from_timestamp()
    hits = _search_stranger_collection(STRANGER_FACE_COLLECTION, vector, 1, day)
    return hits[0] if hits else None


def search_stranger_body(vector: list[float], work_date: Optional[str] = None) -> Optional[tuple[str, float]]:
    """Best body (OSNet) match in stranger_bodies for the given calendar day."""
    day = work_date or work_date_from_timestamp()
    hits = _search_stranger_collection(STRANGER_BODY_COLLECTION, vector, 1, day)
    return hits[0] if hits else None


def _stranger_dedup_candidate_scores(
    face_emb: Optional[list[float]],
    body_emb: Optional[list[float]],
    top_k: int,
    work_date: str,
) -> dict[str, dict[str, float]]:
    """Union of top-k face/body hits → per-stranger modality scores (same work_date only)."""
    scores: dict[str, dict[str, float]] = {}
    if face_emb:
        for sid, sc in _search_stranger_collection(STRANGER_FACE_COLLECTION, face_emb, top_k, work_date):
            scores.setdefault(sid, {})['face'] = max(scores.get(sid, {}).get('face', 0.0), sc)
    if body_emb:
        for sid, sc in _search_stranger_collection(STRANGER_BODY_COLLECTION, body_emb, top_k, work_date):
            scores.setdefault(sid, {})['body'] = max(scores.get(sid, {}).get('body', 0.0), sc)
    return scores


def _stranger_dedup_candidate_qualifies(
    parts: dict[str, float],
    *,
    face_weak_below: float,
    dedup_threshold: float,
    body_threshold: float,
) -> tuple[bool, float]:
    """Return (matches, ranking_score) for one stranger dedup candidate."""
    face_sim = parts.get('face')
    body_sim = parts.get('body')
    if face_sim is not None and body_sim is not None:
        if face_sim < face_weak_below:
            return body_sim >= body_threshold, body_sim
        avg = (face_sim + body_sim) / 2.0
        return avg >= dedup_threshold, avg
    if body_sim is not None:
        return body_sim >= body_threshold, body_sim
    if face_sim is not None:
        return face_sim >= dedup_threshold, face_sim
    return False, 0.0


def resolve_stranger_dedup(
    face_emb: Optional[list[float]],
    body_emb: Optional[list[float]],
    threshold: float,
    top_k: int = 10,
    *,
    face_weak_below: float = 0.40,  # overridden via app_settings stranger_face_weak_below
    body_threshold: float = 0.55,  # overridden via app_settings stranger_dedup_body_threshold
    work_date: Optional[str] = None,
) -> Optional[tuple[str, float]]:
    """Reuse stranger_id when the best union candidate passes modality rules.

    Uses top-k from face and body collections (union, not intersection).

    When both modalities exist:
    - face_sim < face_weak_below → match iff body_sim ≥ body_threshold
    - else → match iff (face_sim + body_sim) / 2 ≥ threshold (stranger_dedup_threshold)

    Single modality: body uses body_threshold; face uses threshold.

    Only vectors with matching ``work_date`` (YYYY-MM-DD, Vietnam TZ) are considered.
    """
    if not face_emb and not body_emb:
        return None

    day = work_date or work_date_from_timestamp()
    candidates = _stranger_dedup_candidate_scores(face_emb, body_emb, top_k, day)
    if not candidates:
        return None

    best_id: Optional[str] = None
    best_score = -1.0
    for sid, parts in candidates.items():
        matches, score = _stranger_dedup_candidate_qualifies(
            parts,
            face_weak_below=face_weak_below,
            dedup_threshold=threshold,
            body_threshold=body_threshold,
        )
        if matches and score > best_score:
            best_score = score
            best_id = sid

    if best_id is None:
        return None
    return best_id, best_score


def upsert_stranger(stranger_id: str, vector: list[float]) -> None:
    """Legacy helper — prefer register_stranger_reference."""
    register_stranger_reference(stranger_id, str(uuid.uuid4()), face_emb=vector)


def upsert_stranger_body(stranger_id: str, vector: list[float]) -> None:
    register_stranger_reference(stranger_id, str(uuid.uuid4()), body_emb=vector)


def init_collection() -> None:
    client = get_qdrant()
    existing = [c.name for c in client.get_collections().collections]
    if settings.qdrant_collection not in existing:
        client.create_collection(
            collection_name=settings.qdrant_collection,
            vectors_config=VectorParams(size=EMBEDDING_DIM, distance=Distance.COSINE),
        )
        logger.info('Created Qdrant collection: %s', settings.qdrant_collection)


def upsert(identity_id: str, vector: list[float]) -> None:
    # Drop legacy points (unstable hash id) so only one vector remains per employee.
    delete(identity_id)
    client = get_qdrant()
    point_id = _employee_point_id(identity_id)
    client.upsert(
        collection_name=settings.qdrant_collection,
        points=[
            PointStruct(
                id=point_id,
                vector=vector,
                payload={'identity_id': identity_id},
            )
        ],
    )


def search(vector: list[float], top_k: int = 1) -> Optional[tuple[str, float]]:
    """Return (identity_id, score) of best match, or None if no match above threshold."""
    client = get_qdrant()
    res = client.query_points(
        collection_name=settings.qdrant_collection,
        query=vector,
        limit=top_k,
        with_payload=True,
    )
    results = list(res.points)
    if not results:
        return None
    best = results[0]
    identity_id = best.payload.get('identity_id', '') if best.payload else ''
    return identity_id, float(best.score)


def search_top_k(vector: list[float], top_k: int = 5) -> list[tuple[str, float]]:
    """Qdrant pipeline: ranked identities by similarity to query embedding."""
    client = get_qdrant()
    res = client.query_points(
        collection_name=settings.qdrant_collection,
        query=vector,
        limit=top_k,
        with_payload=True,
    )
    results = list(res.points)
    out: list[tuple[str, float]] = []
    for sp in results:
        iid = sp.payload.get('identity_id', '') if sp.payload else ''
        out.append((iid, float(sp.score)))
    return out


def get_enrolled_vector(identity_id: str) -> Optional[list[float]]:
    """Vector stored for employee (stable point id; scroll fallback for legacy points)."""
    client = get_qdrant()
    pid = _employee_point_id(identity_id)
    pts = client.retrieve(
        collection_name=settings.qdrant_collection,
        ids=[pid],
        with_vectors=True,
    )
    if pts:
        out = _vector_from_point(pts[0].vector)
        if out is not None:
            return out

    try:
        res = client.scroll(
            collection_name=settings.qdrant_collection,
            scroll_filter=Filter(
                must=[FieldCondition(key='identity_id', match=MatchValue(value=identity_id))],
            ),
            limit=1,
            with_vectors=True,
        )
        points = list(res[0])
        if points:
            return _vector_from_point(points[0].vector)
    except Exception as exc:
        logger.warning('get_enrolled_vector scroll fallback failed for %s: %s', identity_id, exc)
    return None


def delete(identity_id: str) -> None:
    client = get_qdrant()
    client.delete(
        collection_name=settings.qdrant_collection,
        points_selector=Filter(
            must=[FieldCondition(key='identity_id', match=MatchValue(value=identity_id))]
        ),
    )
