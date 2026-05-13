import io
import logging

from minio import Minio
from minio.error import S3Error
from minio.lifecycleconfig import LifecycleConfig, Rule, Expiration
from minio.commonconfig import Filter

from app.core.config import settings

logger = logging.getLogger(__name__)

_client: Minio | None = None


def _get_buckets() -> list[str]:
    return [
        settings.minio_bucket_snapshots,
        settings.minio_bucket_enrollment,
        settings.minio_bucket_face_training,
        settings.minio_bucket_models,
    ]


def get_minio() -> Minio:
    global _client
    if _client is None:
        _client = Minio(
            settings.minio_endpoint,
            access_key=settings.minio_access_key,
            secret_key=settings.minio_secret_key,
            secure=False,
        )
    return _client


def init_buckets() -> None:
    client = get_minio()
    for bucket in _get_buckets():
        try:
            if not client.bucket_exists(bucket):
                client.make_bucket(bucket)
                logger.info('Created MinIO bucket: %s', bucket)
        except S3Error as e:
            logger.error('MinIO bucket init error for %s: %s', bucket, e)

    _setup_lifecycle_snapshots_only(client)


def _setup_lifecycle_snapshots_only(client: Minio) -> None:
    """Chỉ bucket snapshots có TTL. face-enrollment / face-training giữ vĩnh viễn (xóa tay khi off-board)."""
    try:
        config = LifecycleConfig([
            Rule(
                rule_filter=Filter(prefix='employees/'),
                rule_id='expire-employee-snapshots',
                status='Enabled',
                expiration=Expiration(days=365),
            ),
            Rule(
                rule_filter=Filter(prefix='strangers/'),
                rule_id='expire-stranger-snapshots',
                status='Enabled',
                expiration=Expiration(days=90),
            ),
        ])
        client.set_bucket_lifecycle(settings.minio_bucket_snapshots, config)
    except S3Error as e:
        logger.warning('Could not set lifecycle policy: %s', e)


def remove_objects_with_prefix(bucket: str, prefix: str) -> int:
    """Xóa mọi object có key bắt đầu bằng prefix (recursive)."""
    client = get_minio()
    removed = 0
    try:
        objects = client.list_objects(bucket, prefix=prefix, recursive=True)
        for obj in objects:
            client.remove_object(bucket, obj.object_name)
            removed += 1
    except S3Error as e:
        logger.warning('MinIO remove prefix failed bucket=%s prefix=%s: %s', bucket, prefix, e)
        raise
    return removed


def put_object(bucket: str, path: str, data: bytes, content_type: str = 'image/jpeg') -> None:
    client = get_minio()
    client.put_object(
        bucket,
        path,
        io.BytesIO(data),
        length=len(data),
        content_type=content_type,
    )


def get_presigned_url(bucket: str, path: str, expires_seconds: int = 3600) -> str:
    from datetime import timedelta
    client = get_minio()
    return client.presigned_get_object(
        bucket,
        path,
        expires=timedelta(seconds=expires_seconds),
    )
