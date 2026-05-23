import type { SettingKey } from './settings-keys.js';

export type SettingCategory =
  | 'app'
  | 'security'
  | 'integrations'
  | 'storage'
  | 'pipeline'
  | 'enrollment'
  | 'face'
  | 'stranger'
  | 'reid'
  | 'tracking';

export type SettingValueType =
  | 'string'
  | 'int'
  | 'float01'
  | 'floatSec'
  | 'url'
  | 'duration'
  | 'cors'
  | 'endpoint'
  | 'bucket';

/** How soon a DB change takes effect in production. */
export type SettingApplyMode =
  | 'immediate'
  | 'ai_cache'
  | 'ai_restart'
  | 'camera_restart'
  | 'app_restart';

export interface SettingFieldMeta {
  key: SettingKey;
  category: SettingCategory;
  /** i18n key suffix: settings:sections.{section} */
  section: string;
  envVar: string;
  valueType: SettingValueType;
  applyMode: SettingApplyMode;
}

export const SETTING_CATEGORY_ORDER: readonly SettingCategory[] = [
  'app',
  'security',
  'integrations',
  'storage',
  'pipeline',
  'enrollment',
  'face',
  'stranger',
  'reid',
  'tracking',
] as const;

export const SETTINGS_FIELD_META: readonly SettingFieldMeta[] = [
  {
    key: 'app_title',
    category: 'app',
    section: 'branding',
    envVar: 'VITE_APP_TITLE',
    valueType: 'string',
    applyMode: 'immediate',
  },
  {
    key: 'cors_origin',
    category: 'security',
    section: 'cors',
    envVar: 'CORS_ORIGIN',
    valueType: 'cors',
    applyMode: 'app_restart',
  },
  {
    key: 'jwt_access_expires',
    category: 'security',
    section: 'jwt',
    envVar: 'JWT_EXPIRES_IN',
    valueType: 'duration',
    applyMode: 'immediate',
  },
  {
    key: 'jwt_refresh_expires',
    category: 'security',
    section: 'jwt',
    envVar: 'JWT_REFRESH_EXPIRES_IN',
    valueType: 'duration',
    applyMode: 'immediate',
  },
  {
    key: 'ai_service_url',
    category: 'integrations',
    section: 'services',
    envVar: 'AI_SERVICE_URL',
    valueType: 'url',
    applyMode: 'immediate',
  },
  {
    key: 'minio_endpoint',
    category: 'storage',
    section: 'connection',
    envVar: 'MINIO_ENDPOINT',
    valueType: 'endpoint',
    applyMode: 'immediate',
  },
  {
    key: 'minio_bucket_snapshots',
    category: 'storage',
    section: 'buckets',
    envVar: 'MINIO_BUCKET_SNAPSHOTS',
    valueType: 'bucket',
    applyMode: 'immediate',
  },
  {
    key: 'minio_bucket_enrollment',
    category: 'storage',
    section: 'buckets',
    envVar: 'MINIO_BUCKET_ENROLLMENT',
    valueType: 'bucket',
    applyMode: 'immediate',
  },
  {
    key: 'minio_bucket_face_training',
    category: 'storage',
    section: 'buckets',
    envVar: 'MINIO_BUCKET_FACE_TRAINING',
    valueType: 'bucket',
    applyMode: 'immediate',
  },
  {
    key: 'minio_bucket_models',
    category: 'storage',
    section: 'buckets',
    envVar: 'MINIO_BUCKET_MODELS',
    valueType: 'bucket',
    applyMode: 'immediate',
  },
  {
    key: 'pipeline_fps',
    category: 'pipeline',
    section: 'throughput',
    envVar: 'PIPELINE_FPS',
    valueType: 'int',
    applyMode: 'ai_cache',
  },
  {
    key: 'yolo_person_conf_threshold',
    category: 'pipeline',
    section: 'detection',
    envVar: 'YOLO_PERSON_CONF_THRESHOLD',
    valueType: 'float01',
    applyMode: 'ai_cache',
  },
  {
    key: 'num_inference_workers',
    category: 'pipeline',
    section: 'throughput',
    envVar: 'NUM_INFERENCE_WORKERS',
    valueType: 'int',
    applyMode: 'ai_restart',
  },
  {
    key: 'enrollment_min_images',
    category: 'enrollment',
    section: 'rules',
    envVar: 'ENROLLMENT_MIN_IMAGES',
    valueType: 'int',
    applyMode: 'ai_cache',
  },
  {
    key: 'enrollment_min_embeddings',
    category: 'enrollment',
    section: 'rules',
    envVar: 'ENROLLMENT_MIN_EMBEDDINGS',
    valueType: 'int',
    applyMode: 'ai_cache',
  },
  {
    key: 'interval_face',
    category: 'face',
    section: 'detection',
    envVar: 'INTERVAL_FACE',
    valueType: 'int',
    applyMode: 'ai_cache',
  },
  {
    key: 'face_det_threshold',
    category: 'face',
    section: 'detection',
    envVar: 'FACE_DET_THRESHOLD',
    valueType: 'float01',
    applyMode: 'ai_cache',
  },
  {
    key: 'face_match_threshold',
    category: 'face',
    section: 'voting',
    envVar: 'FACE_MATCH_THRESHOLD',
    valueType: 'float01',
    applyMode: 'ai_cache',
  },
  {
    key: 'face_confirm_threshold',
    category: 'face',
    section: 'voting',
    envVar: 'FACE_CONFIRM_THRESHOLD',
    valueType: 'float01',
    applyMode: 'ai_cache',
  },
  {
    key: 'face_instant_threshold',
    category: 'face',
    section: 'voting',
    envVar: 'FACE_INSTANT_THRESHOLD',
    valueType: 'float01',
    applyMode: 'ai_cache',
  },
  {
    key: 'face_fast_threshold',
    category: 'face',
    section: 'voting',
    envVar: 'FACE_FAST_THRESHOLD',
    valueType: 'float01',
    applyMode: 'ai_cache',
  },
  {
    key: 'face_confirm_min_votes',
    category: 'face',
    section: 'voting',
    envVar: 'FACE_CONFIRM_MIN_VOTES',
    valueType: 'int',
    applyMode: 'ai_cache',
  },
  {
    key: 'stranger_mark_min_votes',
    category: 'stranger',
    section: 'rules',
    envVar: 'STRANGER_MARK_MIN_VOTES',
    valueType: 'int',
    applyMode: 'ai_cache',
  },
  {
    key: 'stranger_dedup_threshold',
    category: 'stranger',
    section: 'dedup',
    envVar: 'STRANGER_DEDUP_THRESHOLD',
    valueType: 'float01',
    applyMode: 'ai_cache',
  },
  {
    key: 'stranger_dedup_body_threshold',
    category: 'stranger',
    section: 'dedup',
    envVar: 'STRANGER_DEDUP_BODY_THRESHOLD',
    valueType: 'float01',
    applyMode: 'ai_cache',
  },
  {
    key: 'stranger_face_weak_below',
    category: 'stranger',
    section: 'dedup',
    envVar: 'STRANGER_FACE_WEAK_BELOW',
    valueType: 'float01',
    applyMode: 'ai_cache',
  },
  {
    key: 'reid_timeout_seconds',
    category: 'reid',
    section: 'appearance',
    envVar: 'REID_TIMEOUT_SECONDS',
    valueType: 'int',
    applyMode: 'ai_cache',
  },
  {
    key: 'reid_similarity_threshold',
    category: 'reid',
    section: 'appearance',
    envVar: 'REID_SIMILARITY_THRESHOLD',
    valueType: 'float01',
    applyMode: 'ai_cache',
  },
  {
    key: 'max_reid_persons',
    category: 'reid',
    section: 'performance',
    envVar: 'MAX_REID_PERSONS',
    valueType: 'int',
    applyMode: 'ai_cache',
  },
  {
    key: 'bytetrack_high_thresh',
    category: 'tracking',
    section: 'bytetrack',
    envVar: 'BYTETRACK_HIGH_THRESH',
    valueType: 'float01',
    applyMode: 'camera_restart',
  },
  {
    key: 'bytetrack_low_thresh',
    category: 'tracking',
    section: 'bytetrack',
    envVar: 'BYTETRACK_LOW_THRESH',
    valueType: 'float01',
    applyMode: 'camera_restart',
  },
  {
    key: 'bytetrack_new_track_thresh',
    category: 'tracking',
    section: 'bytetrack',
    envVar: 'BYTETRACK_NEW_TRACK_THRESH',
    valueType: 'float01',
    applyMode: 'camera_restart',
  },
  {
    key: 'bytetrack_buffer',
    category: 'tracking',
    section: 'bytetrack',
    envVar: 'BYTETRACK_BUFFER',
    valueType: 'int',
    applyMode: 'camera_restart',
  },
  {
    key: 'bytetrack_match_thresh',
    category: 'tracking',
    section: 'bytetrack',
    envVar: 'BYTETRACK_MATCH_THRESH',
    valueType: 'float01',
    applyMode: 'camera_restart',
  },
  {
    key: 'local_track_min_confirm_sec',
    category: 'tracking',
    section: 'state_machine',
    envVar: 'LOCAL_TRACK_MIN_CONFIRM_SEC',
    valueType: 'floatSec',
    applyMode: 'ai_cache',
  },
  {
    key: 'local_track_max_convert_lost',
    category: 'tracking',
    section: 'state_machine',
    envVar: 'LOCAL_TRACK_MAX_CONVERT_LOST',
    valueType: 'floatSec',
    applyMode: 'ai_cache',
  },
  {
    key: 'local_track_max_lost_sec',
    category: 'tracking',
    section: 'state_machine',
    envVar: 'LOCAL_TRACK_MAX_LOST_SEC',
    valueType: 'floatSec',
    applyMode: 'ai_cache',
  },
  {
    key: 'local_track_max_tentative_sec',
    category: 'tracking',
    section: 'state_machine',
    envVar: 'LOCAL_TRACK_MAX_TENTATIVE_SEC',
    valueType: 'floatSec',
    applyMode: 'ai_cache',
  },
];
