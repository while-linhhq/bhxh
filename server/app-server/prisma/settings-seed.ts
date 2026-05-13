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
    body_track_fps: String(a.bodyTrackFps),
    face_recog_fps: String(a.faceRecogFps),
    reid_timeout_seconds: String(a.reidTimeoutSeconds),
    reid_similarity_threshold: String(a.reidSimilarityThreshold),
    face_match_threshold: String(a.faceMatchThreshold),
    face_confirm_threshold: String(a.faceConfirmThreshold),
    face_confirm_min_votes: String(a.faceConfirmMinVotes),
  };
}
