export const SETTING_KEYS = [
  'app_title',
  'cors_origin',
  'ai_service_url',
  'jwt_access_expires',
  'jwt_refresh_expires',
  'minio_endpoint',
  'minio_bucket_snapshots',
  'minio_bucket_enrollment',
  'minio_bucket_face_training',
  'minio_bucket_models',
  'enrollment_min_images',
  'enrollment_min_embeddings',
  'num_inference_workers',
  'body_track_fps',
  'face_recog_fps',
  'reid_timeout_seconds',
  'reid_similarity_threshold',
  'face_match_threshold',
  'face_confirm_threshold',
  'face_confirm_min_votes',
] as const;

export type SettingKey = (typeof SETTING_KEYS)[number];
