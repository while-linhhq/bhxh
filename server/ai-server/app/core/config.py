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

    # YOLO26 person detection (ByteTrack + OSNet body crops).
    yolo_weights_detect: str = 'yolo26n.pt'
    yolo_inference_imgsz: int = 640

    # Dashboard camera stats publish interval (seconds) — SSE ~1 event per interval
    camera_stats_interval_sec: float = 5.0

    # Debug live preview (dashboard) — separate from pipeline_fps
    debug_preview_max_width: int = 640
    debug_preview_fps: float = 3.0
    debug_preview_jpeg_quality: int = 70
    # Min YOLO person-detection confidence (class 0) — pipeline + debug preview overlay.
    yolo_person_conf_threshold: float = 0.35
    # Deprecated alias; use YOLO_PERSON_CONF_THRESHOLD. Kept for old .env only.
    debug_preview_min_person_conf: float = 0.35

    num_inference_workers: int = 1
    # Single pipeline FPS cap (capture enqueue + face/body on same cadence)
    pipeline_fps: int = 15
    reid_timeout_seconds: int = 30
    reid_similarity_threshold: float = 0.75
    # InsightFace RetinaFace det_thresh — min detection score for a face box.
    # Pipeline frames between face recognition attempts per CONFIRMED track (body crop).
    interval_face: int = 5
    face_det_threshold: float = 0.5
    face_match_threshold: float = 0.65
    face_confirm_threshold: float = 0.72    # ≥3 votes needed at this avg score
    face_instant_threshold: float = 0.88   # confirm immediately with 1 vote
    face_fast_threshold: float = 0.80      # confirm with 2 votes
    face_confirm_min_votes: int = 3
    # After this many face votes with no employee above face_match_threshold → Redis stranger_alert.
    stranger_mark_min_votes: int = 3
    # Stranger dedup: avg(face, body) must be ≥ this when face is not weak.
    stranger_dedup_threshold: float = 0.55
    # When face sim < stranger_face_weak_below, body sim must be ≥ this to reuse stranger_id.
    stranger_dedup_body_threshold: float = 0.55
    # Face sim below this → dedup uses body_threshold instead of avg(face, body).
    stranger_face_weak_below: float = 0.40
    enrollment_min_images: int = 5
    enrollment_min_embeddings: int = 3
    # Weight of existing Qdrant template when merging stranger/camera augment (rest = new samples).
    enrollment_augment_existing_weight: float = 0.55

    # ReID (runtime-tunable via app_settings)
    max_reid_persons: int = 3

    # ByteTrack (applies on camera restart)
    bytetrack_high_thresh: float = 0.25
    bytetrack_low_thresh: float = 0.10
    bytetrack_new_track_thresh: float = 0.25
    bytetrack_buffer: int = 30
    bytetrack_match_thresh: float = 0.80

    # Local track state machine (runtime-tunable via app_settings, ai_cache)
    local_track_min_confirm_sec: float = 1.0
    local_track_max_convert_lost: float = 2.0
    local_track_max_lost_sec: float = 4.0
    local_track_max_tentative_sec: float = 2.0


settings = Settings()
