/** Read-only catalog of ai-server / app-server .env params (not editable via admin UI). */
export type EnvOnlyCategory =
  | 'infra'
  | 'pipeline'
  | 'detection'
  | 'debug'
  | 'secrets';

export interface EnvOnlyParam {
  envVar: string;
  category: EnvOnlyCategory;
  server: 'ai-server' | 'app-server' | 'both';
}

export const ENV_ONLY_CATEGORY_ORDER: readonly EnvOnlyCategory[] = [
  'infra',
  'pipeline',
  'detection',
  'debug',
  'secrets',
] as const;

export const ENV_ONLY_PARAMS: readonly EnvOnlyParam[] = [
  { envVar: 'DATABASE_URL', category: 'infra', server: 'both' },
  { envVar: 'REDIS_URL', category: 'infra', server: 'both' },
  { envVar: 'QDRANT_URL', category: 'infra', server: 'ai-server' },
  { envVar: 'QDRANT_COLLECTION', category: 'infra', server: 'ai-server' },
  { envVar: 'CUDA_VISIBLE_DEVICES', category: 'infra', server: 'ai-server' },
  { envVar: 'INFERENCE_MAX_WIDTH', category: 'pipeline', server: 'ai-server' },
  { envVar: 'RTSP_FFMPEG_OPTIONS', category: 'pipeline', server: 'ai-server' },
  { envVar: 'RTSP_POST_CONNECT_FLUSH_FRAMES', category: 'pipeline', server: 'ai-server' },
  { envVar: 'YOLO_WEIGHTS_POSE', category: 'detection', server: 'ai-server' },
  { envVar: 'YOLO_WEIGHTS_DETECT', category: 'detection', server: 'ai-server' },
  { envVar: 'YOLO_INFERENCE_IMGSZ', category: 'detection', server: 'ai-server' },
  { envVar: 'CAMERA_STATS_INTERVAL_SEC', category: 'debug', server: 'ai-server' },
  { envVar: 'DEBUG_PREVIEW_MAX_WIDTH', category: 'debug', server: 'ai-server' },
  { envVar: 'DEBUG_PREVIEW_FPS', category: 'debug', server: 'ai-server' },
  { envVar: 'DEBUG_PREVIEW_JPEG_QUALITY', category: 'debug', server: 'ai-server' },
  { envVar: 'DEBUG_PREVIEW_MIN_PERSON_CONF', category: 'debug', server: 'ai-server' },
  { envVar: 'JWT_SECRET', category: 'secrets', server: 'app-server' },
  { envVar: 'MINIO_ACCESS_KEY', category: 'secrets', server: 'both' },
  { envVar: 'MINIO_SECRET_KEY', category: 'secrets', server: 'both' },
  { envVar: 'PORT', category: 'infra', server: 'app-server' },
  { envVar: 'TRUST_PROXY', category: 'infra', server: 'app-server' },
] as const;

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
  | 'pose'
  | 'tracking';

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
  'pose',
  'tracking',
] as const;

export type SettingValueType =
  | 'string'
  | 'int'
  | 'float01'
  | 'url'
  | 'duration'
  | 'cors'
  | 'endpoint'
  | 'bucket';

export type SettingApplyMode =
  | 'immediate'
  | 'ai_cache'
  | 'ai_restart'
  | 'camera_restart'
  | 'app_restart';
