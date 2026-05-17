from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

# Always load server/ai-server/.env regardless of process cwd (uvicorn may start elsewhere).
_AI_SERVER_ROOT = Path(__file__).resolve().parents[2]
_ENV_FILE = _AI_SERVER_ROOT / '.env'


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=_ENV_FILE,
        env_file_encoding='utf-8',
        extra='ignore',
    )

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

    # RTSP / FFmpeg (OpenCV VideoCapture). Pipe-separated key;value pairs.
    # loglevel;quiet suppresses HEVC "Could not find ref with POC" stderr spam on mid-GOP join.
    rtsp_ffmpeg_options: str = (
        'rtsp_transport;tcp|stimeout;5000000|fflags;+discardcorrupt|err_detect;ignore_err|loglevel;quiet'
    )
    # After connect, discard N reads so decoder catches an IDR keyframe (HEVC needs this).
    rtsp_post_connect_flush_frames: int = 45

    # Inference — INFERENCE_MAX_WIDTH=0 keeps full RTSP resolution for AI (higher RAM use).
    inference_max_width: int = 0

    # Dashboard camera stats publish interval (seconds) — SSE ~1 event per interval
    camera_stats_interval_sec: float = 5.0

    num_inference_workers: int = 1
    # Single pipeline FPS cap (capture enqueue + face/body on same cadence)
    pipeline_fps: int = 15
    reid_timeout_seconds: int = 30
    reid_similarity_threshold: float = 0.75
    face_match_threshold: float = 0.65
    face_confirm_threshold: float = 0.72
    face_confirm_min_votes: int = 3
    enrollment_min_images: int = 5
    enrollment_min_embeddings: int = 3

    # ReID & skeleton (runtime-tunable via app_settings)
    combined_reid_threshold: float = 0.50
    skeleton_weight: float = 0.60
    handoff_skeleton_threshold: float = 0.45
    face_quality_threshold: float = 0.50
    max_reid_persons: int = 3
    skeleton_conf_threshold: float = 0.30

    # ByteTrack (applies on camera restart)
    bytetrack_high_thresh: float = 0.25
    bytetrack_low_thresh: float = 0.10
    bytetrack_new_track_thresh: float = 0.25
    bytetrack_buffer: int = 30
    bytetrack_match_thresh: float = 0.80


settings = Settings()
