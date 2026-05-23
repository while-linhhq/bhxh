import { AI_SETTINGS_DEFAULTS } from '../config/ai-settings-defaults.js';
import { env, parseCorsOrigins } from '../config/env.js';
import type { SettingKey } from '../config/settings-keys.js';
import { SETTING_KEYS } from '../config/settings-keys.js';

/** Giá trị seed `app_settings` — đồng bộ với .env / mặc định app-server + AI. */
export function buildAppSettingsFromEnv(): Record<SettingKey, string> {
  const a = AI_SETTINGS_DEFAULTS;
  const corsRaw = process.env.CORS_ORIGIN?.trim() ?? '';
  const corsStored = corsRaw || [...parseCorsOrigins(undefined, env.nodeEnv)].join(',');

  return {
    app_title: process.env.APP_TITLE?.trim() || 'Hệ thống Chấm Công BHXH',
    cors_origin: corsStored,
    ai_service_url: env.aiServiceUrl,
    jwt_access_expires: env.jwt.expiresIn,
    jwt_refresh_expires: env.jwt.refreshExpiresIn,
    minio_endpoint: env.minio.endpoint,
    minio_bucket_snapshots: env.minio.bucketSnapshots,
    minio_bucket_enrollment: env.minio.bucketEnrollment,
    minio_bucket_face_training: env.minio.bucketFaceTraining,
    minio_bucket_models: env.minio.bucketModels,
    enrollment_min_images: String(a.enrollmentMinImages),
    enrollment_min_embeddings: String(a.enrollmentMinEmbeddings),
    num_inference_workers: String(a.numInferenceWorkers),
    pipeline_fps: String(a.pipelineFps),
    yolo_person_conf_threshold: String(a.yoloPersonConfThreshold),
    reid_timeout_seconds: String(a.reidTimeoutSeconds),
    reid_similarity_threshold: String(a.reidSimilarityThreshold),
    interval_face: String(a.intervalFace),
    face_det_threshold: String(a.faceDetThreshold),
    face_match_threshold: String(a.faceMatchThreshold),
    face_confirm_threshold: String(a.faceConfirmThreshold),
    face_instant_threshold: String(a.faceInstantThreshold),
    face_fast_threshold: String(a.faceFastThreshold),
    face_confirm_min_votes: String(a.faceConfirmMinVotes),
    stranger_mark_min_votes: String(a.strangerMarkMinVotes),
    stranger_dedup_threshold: String(a.strangerDedupThreshold),
    stranger_dedup_body_threshold: String(a.strangerDedupBodyThreshold),
    stranger_face_weak_below: String(a.strangerFaceWeakBelow),
    max_reid_persons: String(a.maxReidPersons),
    bytetrack_high_thresh: String(a.bytetrackHighThresh),
    bytetrack_low_thresh: String(a.bytetrackLowThresh),
    bytetrack_new_track_thresh: String(a.bytetrackNewTrackThresh),
    bytetrack_buffer: String(a.bytetrackBuffer),
    bytetrack_match_thresh: String(a.bytetrackMatchThresh),
    local_track_min_confirm_sec: String(a.localTrackMinConfirmSec),
    local_track_max_convert_lost: String(a.localTrackMaxConvertLost),
    local_track_max_lost_sec: String(a.localTrackMaxLostSec),
    local_track_max_tentative_sec: String(a.localTrackMaxTentativeSec),
  };
}
