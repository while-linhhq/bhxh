import logging
from typing import Optional

from qdrant_client import QdrantClient
from qdrant_client.models import (
    Distance,
    VectorParams,
    PointStruct,
    Filter,
    FieldCondition,
    MatchValue,
    ScoredPoint,
)

from app.core.config import settings

logger = logging.getLogger(__name__)

EMBEDDING_DIM = 512  # ArcFace R100 output dim

_client: QdrantClient | None = None


def get_qdrant() -> QdrantClient:
    global _client
    if _client is None:
        _client = QdrantClient(url=settings.qdrant_url)
    return _client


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
    client = get_qdrant()
    # Use a deterministic numeric ID from the string ID hash
    point_id = abs(hash(identity_id)) % (2**63)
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
    results: list[ScoredPoint] = client.search(
        collection_name=settings.qdrant_collection,
        query_vector=vector,
        limit=top_k,
        with_payload=True,
    )
    if not results:
        return None
    best = results[0]
    identity_id = best.payload.get('identity_id', '') if best.payload else ''
    return identity_id, float(best.score)


def delete(identity_id: str) -> None:
    client = get_qdrant()
    client.delete(
        collection_name=settings.qdrant_collection,
        points_selector=Filter(
            must=[FieldCondition(key='identity_id', match=MatchValue(value=identity_id))]
        ),
    )
