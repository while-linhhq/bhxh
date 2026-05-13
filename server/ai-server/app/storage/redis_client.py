import redis as redis_sync
import redis.asyncio as redis_async

from app.core.config import settings

# Sync client (for pipeline/managers — blocking operations)
_sync_client: redis_sync.Redis | None = None

# Async client (for API endpoints)
_async_client: redis_async.Redis | None = None


def get_sync_redis() -> redis_sync.Redis:
    global _sync_client
    if _sync_client is None:
        _sync_client = redis_sync.Redis.from_url(
            settings.redis_url,
            decode_responses=True,
        )
    return _sync_client


def get_async_redis() -> redis_async.Redis:
    global _async_client
    if _async_client is None:
        _async_client = redis_async.Redis.from_url(
            settings.redis_url,
            decode_responses=True,
        )
    return _async_client
