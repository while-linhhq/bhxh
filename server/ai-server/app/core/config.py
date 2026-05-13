from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file='.env', extra='ignore')

    app_name: str = 'AI Service'

    # Database
    database_url: str = 'postgresql://postgres:postgres@localhost:5432/attendance'

    # Redis
    redis_url: str = 'redis://localhost:6379'

    # MinIO
    minio_endpoint: str = 'localhost:9000'
    minio_access_key: str = 'minioadmin'
    minio_secret_key: str = 'minioadmin'
    minio_bucket_snapshots: str = 'snapshots'
    minio_bucket_enrollment: str = 'face-enrollment'
    minio_bucket_face_training: str = 'face-training'
    minio_bucket_models: str = 'model-registry'

    # Qdrant
    qdrant_url: str = 'http://localhost:6333'
    qdrant_collection: str = 'face_embeddings'

    # CUDA
    cuda_visible_devices: str = '0'

    # Inference config
    num_inference_workers: int = 4
    body_track_fps: int = 10
    face_recog_fps: int = 3
    reid_timeout_seconds: int = 30
    reid_similarity_threshold: float = 0.75
    face_match_threshold: float = 0.65
    face_confirm_threshold: float = 0.72
    face_confirm_min_votes: int = 3
    enrollment_min_images: int = 5
    enrollment_min_embeddings: int = 3


settings = Settings()
