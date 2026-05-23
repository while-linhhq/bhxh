import { AI_SETTINGS_DEFAULTS } from '../config/ai-settings-defaults.js';
import { SETTING_KEYS } from '../config/settings-keys.js';
import type { SettingKey } from '../config/settings-keys.js';
import { env, parseCorsOrigins } from '../config/env.js';
import { AppError } from '../utils/app-error.js';
import { db } from './db.js';

export type { SettingKey } from '../config/settings-keys.js';

export interface SettingsSnapshot {
  appTitle: string;
  corsOrigins: readonly string[];
  aiServiceUrl: string;
  jwtAccessExpires: string;
  jwtRefreshExpires: string;
  minioEndpoint: string;
  minioBucketSnapshots: string;
  minioBucketEnrollment: string;
  minioBucketFaceTraining: string;
  minioBucketModels: string;
  enrollmentMinImages: number;
  enrollmentMinEmbeddings: number;
  numInferenceWorkers: number;
  pipelineFps: number;
  yoloPersonConfThreshold: number;
  reidTimeoutSeconds: number;
  reidSimilarityThreshold: number;
  intervalFace: number;
  faceDetThreshold: number;
  faceMatchThreshold: number;
  faceConfirmThreshold: number;
  faceConfirmMinVotes: number;
  strangerMarkMinVotes: number;
  maxReidPersons: number;
  bytetrackHighThresh: number;
  bytetrackLowThresh: number;
  bytetrackNewTrackThresh: number;
  bytetrackBuffer: number;
  bytetrackMatchThresh: number;
  localTrackMinConfirmSec: number;
  localTrackMaxConvertLost: number;
  localTrackMaxLostSec: number;
  localTrackMaxTentativeSec: number;
  faceInstantThreshold: number;
  faceFastThreshold: number;
  strangerDedupThreshold: number;
  strangerDedupBodyThreshold: number;
  strangerFaceWeakBelow: number;
}

function defaultsFromEnv(): Omit<SettingsSnapshot, 'corsOrigins'> & { corsOriginRaw: string } {
  const a = AI_SETTINGS_DEFAULTS;
  return {
    appTitle: 'Hệ thống Chấm Công BHXH',
    corsOriginRaw: process.env.CORS_ORIGIN ?? '',
    aiServiceUrl: env.aiServiceUrl,
    jwtAccessExpires: env.jwt.expiresIn,
    jwtRefreshExpires: env.jwt.refreshExpiresIn,
    minioEndpoint: env.minio.endpoint,
    minioBucketSnapshots: env.minio.bucketSnapshots,
    minioBucketEnrollment: env.minio.bucketEnrollment,
    minioBucketFaceTraining: env.minio.bucketFaceTraining,
    minioBucketModels: env.minio.bucketModels,
    enrollmentMinImages: a.enrollmentMinImages,
    enrollmentMinEmbeddings: a.enrollmentMinEmbeddings,
    numInferenceWorkers: a.numInferenceWorkers,
    pipelineFps: a.pipelineFps,
    yoloPersonConfThreshold: a.yoloPersonConfThreshold,
    reidTimeoutSeconds: a.reidTimeoutSeconds,
    reidSimilarityThreshold: a.reidSimilarityThreshold,
    intervalFace: a.intervalFace,
    faceDetThreshold: a.faceDetThreshold,
    faceMatchThreshold: a.faceMatchThreshold,
    faceConfirmThreshold: a.faceConfirmThreshold,
    faceConfirmMinVotes: a.faceConfirmMinVotes,
    strangerMarkMinVotes: a.strangerMarkMinVotes,
    maxReidPersons: a.maxReidPersons,
    bytetrackHighThresh: a.bytetrackHighThresh,
    bytetrackLowThresh: a.bytetrackLowThresh,
    bytetrackNewTrackThresh: a.bytetrackNewTrackThresh,
    bytetrackBuffer: a.bytetrackBuffer,
    bytetrackMatchThresh: a.bytetrackMatchThresh,
    localTrackMinConfirmSec: a.localTrackMinConfirmSec,
    localTrackMaxConvertLost: a.localTrackMaxConvertLost,
    localTrackMaxLostSec: a.localTrackMaxLostSec,
    localTrackMaxTentativeSec: a.localTrackMaxTentativeSec,
    faceInstantThreshold: a.faceInstantThreshold,
    faceFastThreshold: a.faceFastThreshold,
    strangerDedupThreshold: a.strangerDedupThreshold,
    strangerDedupBodyThreshold: a.strangerDedupBodyThreshold,
    strangerFaceWeakBelow: a.strangerFaceWeakBelow,
  };
}

function parseIntBounded(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const n = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function parseFloatBounded(raw: string | undefined, fallback: number, min: number, max: number): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const n = Number.parseFloat(raw.trim());
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function resolveCorsList(corsOriginRaw: string): readonly string[] {
  const raw = corsOriginRaw.trim();
  const primary = raw ? parseCorsOrigins(corsOriginRaw, env.nodeEnv) : env.corsOrigins;
  if (env.nodeEnv === 'production') {
    return primary;
  }
  return [...new Set([...primary, ...env.corsOrigins])];
}

function buildAiSlice(map: Map<string, string>, d: ReturnType<typeof defaultsFromEnv>): Pick<
  SettingsSnapshot,
  | 'enrollmentMinImages'
  | 'enrollmentMinEmbeddings'
  | 'numInferenceWorkers'
  | 'pipelineFps'
  | 'yoloPersonConfThreshold'
  | 'reidTimeoutSeconds'
  | 'reidSimilarityThreshold'
  | 'intervalFace'
  | 'faceDetThreshold'
  | 'faceMatchThreshold'
  | 'faceConfirmThreshold'
  | 'faceConfirmMinVotes'
  | 'strangerMarkMinVotes'
  | 'maxReidPersons'
  | 'bytetrackHighThresh'
  | 'bytetrackLowThresh'
  | 'bytetrackNewTrackThresh'
  | 'bytetrackBuffer'
  | 'bytetrackMatchThresh'
  | 'localTrackMinConfirmSec'
  | 'localTrackMaxConvertLost'
  | 'localTrackMaxLostSec'
  | 'localTrackMaxTentativeSec'
  | 'faceInstantThreshold'
  | 'faceFastThreshold'
  | 'strangerDedupThreshold'
  | 'strangerFaceWeakBelow'
> {
  return {
    enrollmentMinImages: parseIntBounded(map.get('enrollment_min_images'), d.enrollmentMinImages, 1, 30),
    enrollmentMinEmbeddings: parseIntBounded(
      map.get('enrollment_min_embeddings'),
      d.enrollmentMinEmbeddings,
      1,
      30,
    ),
    numInferenceWorkers: parseIntBounded(map.get('num_inference_workers'), d.numInferenceWorkers, 1, 32),
    pipelineFps: parseIntBounded(
      map.get('pipeline_fps') ?? map.get('body_track_fps'),
      d.pipelineFps,
      1,
      120,
    ),
    yoloPersonConfThreshold: parseFloatBounded(
      map.get('yolo_person_conf_threshold'),
      d.yoloPersonConfThreshold,
      0,
      1,
    ),
    reidTimeoutSeconds: parseIntBounded(map.get('reid_timeout_seconds'), d.reidTimeoutSeconds, 1, 600),
    reidSimilarityThreshold: parseFloatBounded(
      map.get('reid_similarity_threshold'),
      d.reidSimilarityThreshold,
      0,
      1,
    ),
    intervalFace: parseIntBounded(map.get('interval_face'), d.intervalFace, 0, 120),
    faceDetThreshold: parseFloatBounded(map.get('face_det_threshold'), d.faceDetThreshold, 0, 1),
    faceMatchThreshold: parseFloatBounded(map.get('face_match_threshold'), d.faceMatchThreshold, 0, 1),
    faceConfirmThreshold: parseFloatBounded(
      map.get('face_confirm_threshold'),
      d.faceConfirmThreshold,
      0,
      1,
    ),
    faceConfirmMinVotes: parseIntBounded(map.get('face_confirm_min_votes'), d.faceConfirmMinVotes, 1, 50),
    strangerMarkMinVotes: parseIntBounded(
      map.get('stranger_mark_min_votes'),
      d.strangerMarkMinVotes,
      1,
      100,
    ),
    maxReidPersons: parseIntBounded(map.get('max_reid_persons'), d.maxReidPersons, 1, 10),
    bytetrackHighThresh: parseFloatBounded(map.get('bytetrack_high_thresh'), d.bytetrackHighThresh, 0, 1),
    bytetrackLowThresh: parseFloatBounded(map.get('bytetrack_low_thresh'), d.bytetrackLowThresh, 0, 1),
    bytetrackNewTrackThresh: parseFloatBounded(map.get('bytetrack_new_track_thresh'), d.bytetrackNewTrackThresh, 0, 1),
    bytetrackBuffer: parseIntBounded(map.get('bytetrack_buffer'), d.bytetrackBuffer, 1, 300),
    bytetrackMatchThresh: parseFloatBounded(map.get('bytetrack_match_thresh'), d.bytetrackMatchThresh, 0, 1),
    localTrackMinConfirmSec: parseFloatBounded(
      map.get('local_track_min_confirm_sec'),
      d.localTrackMinConfirmSec,
      0.1,
      120,
    ),
    localTrackMaxConvertLost: parseFloatBounded(
      map.get('local_track_max_convert_lost'),
      d.localTrackMaxConvertLost,
      0.1,
      120,
    ),
    localTrackMaxLostSec: parseFloatBounded(
      map.get('local_track_max_lost_sec'),
      d.localTrackMaxLostSec,
      0.1,
      600,
    ),
    localTrackMaxTentativeSec: parseFloatBounded(
      map.get('local_track_max_tentative_sec'),
      d.localTrackMaxTentativeSec,
      0.1,
      120,
    ),
    faceInstantThreshold: parseFloatBounded(map.get('face_instant_threshold'), d.faceInstantThreshold, 0, 1),
    faceFastThreshold: parseFloatBounded(map.get('face_fast_threshold'), d.faceFastThreshold, 0, 1),
    strangerDedupThreshold: parseFloatBounded(map.get('stranger_dedup_threshold'), d.strangerDedupThreshold, 0, 1),
    strangerDedupBodyThreshold: parseFloatBounded(
      map.get('stranger_dedup_body_threshold'),
      d.strangerDedupBodyThreshold,
      0,
      1,
    ),
    strangerFaceWeakBelow: parseFloatBounded(
      map.get('stranger_face_weak_below'),
      d.strangerFaceWeakBelow,
      0,
      1,
    ),
  };
}

export function validateSettingsMapOrThrow(map: Map<string, string>): void {
  const d = defaultsFromEnv();
  const ai = buildAiSlice(map, d);
  if (ai.enrollmentMinEmbeddings > ai.enrollmentMinImages) {
    throw new AppError(
      'Số embedding tối thiểu phải ≤ số ảnh tải lên tối thiểu',
      422,
      'VALIDATION_ERROR',
    );
  }
  if (ai.strangerMarkMinVotes < ai.faceConfirmMinVotes) {
    throw new AppError(
      'Người lạ — số vote tối thiểu phải ≥ số vote xác nhận nhân viên',
      422,
      'VALIDATION_ERROR',
    );
  }
}

let snapshot: SettingsSnapshot = (() => {
  const d = defaultsFromEnv();
  const empty = new Map<string, string>();
  const ai = buildAiSlice(empty, d);
  return {
    appTitle: d.appTitle,
    corsOrigins: resolveCorsList(d.corsOriginRaw),
    aiServiceUrl: d.aiServiceUrl,
    jwtAccessExpires: d.jwtAccessExpires,
    jwtRefreshExpires: d.jwtRefreshExpires,
    minioEndpoint: d.minioEndpoint,
    minioBucketSnapshots: d.minioBucketSnapshots,
    minioBucketEnrollment: d.minioBucketEnrollment,
    minioBucketFaceTraining: d.minioBucketFaceTraining,
    minioBucketModels: d.minioBucketModels,
    ...ai,
  };
})();

export function getSettingsSnapshot(): SettingsSnapshot {
  return snapshot;
}

export async function refreshSettingsCache(): Promise<void> {
  const rows = await db.appSetting.findMany({
    where: { key: { in: [...SETTING_KEYS] } },
  });
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const d = defaultsFromEnv();

  const appTitle = map.get('app_title')?.trim() || d.appTitle;
  const corsRaw = map.get('cors_origin') ?? '';
  const aiServiceUrl = map.get('ai_service_url')?.trim() || d.aiServiceUrl;
  const jwtAccessExpires = map.get('jwt_access_expires')?.trim() || d.jwtAccessExpires;
  const jwtRefreshExpires = map.get('jwt_refresh_expires')?.trim() || d.jwtRefreshExpires;
  const minioEndpoint = map.get('minio_endpoint')?.trim() || d.minioEndpoint;
  const minioBucketSnapshots = map.get('minio_bucket_snapshots')?.trim() || d.minioBucketSnapshots;
  const minioBucketEnrollment = map.get('minio_bucket_enrollment')?.trim() || d.minioBucketEnrollment;
  const minioBucketFaceTraining = map.get('minio_bucket_face_training')?.trim() || d.minioBucketFaceTraining;
  const minioBucketModels = map.get('minio_bucket_models')?.trim() || d.minioBucketModels;

  let ai = buildAiSlice(map, d);
  if (ai.enrollmentMinEmbeddings > ai.enrollmentMinImages) {
    ai = { ...ai, enrollmentMinEmbeddings: ai.enrollmentMinImages };
  }
  if (ai.strangerMarkMinVotes < ai.faceConfirmMinVotes) {
    ai = { ...ai, strangerMarkMinVotes: ai.faceConfirmMinVotes };
  }

  snapshot = {
    appTitle,
    corsOrigins: resolveCorsList(corsRaw),
    aiServiceUrl,
    jwtAccessExpires,
    jwtRefreshExpires,
    minioEndpoint,
    minioBucketSnapshots,
    minioBucketEnrollment,
    minioBucketFaceTraining,
    minioBucketModels,
    ...ai,
  };
}
