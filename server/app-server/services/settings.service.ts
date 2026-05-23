import { SETTINGS_FIELD_META } from '../config/settings-metadata.js';
import { SETTING_KEYS, type SettingKey } from '../config/settings-keys.js';
import { getSettingsSnapshot, refreshSettingsCache, validateSettingsMapOrThrow } from './settings-cache.js';
import { db } from './db.js';

function effectiveAsString(key: SettingKey): string {
  const s = getSettingsSnapshot();
  switch (key) {
    case 'app_title':
      return s.appTitle;
    case 'cors_origin':
      return [...s.corsOrigins].join(',');
    case 'ai_service_url':
      return s.aiServiceUrl;
    case 'jwt_access_expires':
      return s.jwtAccessExpires;
    case 'jwt_refresh_expires':
      return s.jwtRefreshExpires;
    case 'minio_endpoint':
      return s.minioEndpoint;
    case 'minio_bucket_snapshots':
      return s.minioBucketSnapshots;
    case 'minio_bucket_enrollment':
      return s.minioBucketEnrollment;
    case 'minio_bucket_face_training':
      return s.minioBucketFaceTraining;
    case 'minio_bucket_models':
      return s.minioBucketModels;
    case 'enrollment_min_images':
      return String(s.enrollmentMinImages);
    case 'enrollment_min_embeddings':
      return String(s.enrollmentMinEmbeddings);
    case 'num_inference_workers':
      return String(s.numInferenceWorkers);
    case 'pipeline_fps':
      return String(s.pipelineFps);
    case 'yolo_person_conf_threshold':
      return String(s.yoloPersonConfThreshold);
    case 'reid_timeout_seconds':
      return String(s.reidTimeoutSeconds);
    case 'reid_similarity_threshold':
      return String(s.reidSimilarityThreshold);
    case 'interval_face':
      return String(s.intervalFace);
    case 'face_det_threshold':
      return String(s.faceDetThreshold);
    case 'face_match_threshold':
      return String(s.faceMatchThreshold);
    case 'face_confirm_threshold':
      return String(s.faceConfirmThreshold);
    case 'face_confirm_min_votes':
      return String(s.faceConfirmMinVotes);
    case 'stranger_mark_min_votes':
      return String(s.strangerMarkMinVotes);
    case 'max_reid_persons':
      return String(s.maxReidPersons);
    case 'bytetrack_high_thresh':
      return String(s.bytetrackHighThresh);
    case 'bytetrack_low_thresh':
      return String(s.bytetrackLowThresh);
    case 'bytetrack_new_track_thresh':
      return String(s.bytetrackNewTrackThresh);
    case 'bytetrack_buffer':
      return String(s.bytetrackBuffer);
    case 'bytetrack_match_thresh':
      return String(s.bytetrackMatchThresh);
    case 'local_track_min_confirm_sec':
      return String(s.localTrackMinConfirmSec);
    case 'local_track_max_convert_lost':
      return String(s.localTrackMaxConvertLost);
    case 'local_track_max_lost_sec':
      return String(s.localTrackMaxLostSec);
    case 'local_track_max_tentative_sec':
      return String(s.localTrackMaxTentativeSec);
    case 'face_instant_threshold':
      return String(s.faceInstantThreshold);
    case 'face_fast_threshold':
      return String(s.faceFastThreshold);
    case 'stranger_dedup_threshold':
      return String(s.strangerDedupThreshold);
    case 'stranger_dedup_body_threshold':
      return String(s.strangerDedupBodyThreshold);
    case 'stranger_face_weak_below':
      return String(s.strangerFaceWeakBelow);
    default: {
      const _x: never = key;
      return _x;
    }
  }
}

export async function listSettingsForAdmin() {
  const rows = await db.appSetting.findMany({
    where: { key: { in: SETTINGS_FIELD_META.map((m) => m.key) } },
  });
  const map = new Map(rows.map((r) => [r.key, r.value]));

  return SETTINGS_FIELD_META.map((meta) => ({
    key: meta.key,
    category: meta.category,
    section: meta.section,
    envVar: meta.envVar,
    valueType: meta.valueType,
    applyMode: meta.applyMode,
    dbValue: map.has(meta.key) ? map.get(meta.key)! : null,
    effectiveValue: effectiveAsString(meta.key),
  }));
}

export async function upsertSettings(updates: Partial<Record<SettingKey, string>>) {
  const entries = Object.entries(updates) as [SettingKey, string][];
  const existing = await db.appSetting.findMany({
    where: { key: { in: [...SETTING_KEYS] } },
  });
  const map = new Map(existing.map((r) => [r.key, r.value]));
  for (const [key, value] of entries) {
    if (!value.trim()) {
      map.delete(key);
    } else {
      map.set(key, value.trim());
    }
  }
  validateSettingsMapOrThrow(map);

  for (const [key, value] of entries) {
    if (!value.trim()) {
      await db.appSetting.deleteMany({ where: { key } });
    } else {
      await db.appSetting.upsert({
        where: { key },
        create: { key, value: value.trim() },
        update: { value: value.trim() },
      });
    }
  }
  await refreshSettingsCache();
}
