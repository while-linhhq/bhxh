import { z } from 'zod';

import { SETTING_KEYS, type SettingKey } from '../config/settings-keys.js';
import { AppError } from '../utils/app-error.js';

const jwtDuration = z
  .string()
  .min(1)
  .max(32)
  .regex(/^\d+[smhd]$/i, 'Dùng dạng số + đơn vị: s, m, h, d (vd. 15m, 7d)');

const urlHttp = z.string().url().max(512);

const bucketName = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[a-z0-9][a-z0-9-]*[a-z0-9]$|^[a-z0-9]$/i, 'Bucket name không hợp lệ');

const endpoint = z
  .string()
  .min(1)
  .max(512)
  .regex(/^[\w.-]+(:\d+)?$/, 'Endpoint dạng host:port hoặc host');

function aiInt(min: number, max: number) {
  return z.union([
    z.literal(''),
    z
      .string()
      .regex(/^\d+$/)
      .refine((s) => {
        const n = Number.parseInt(s, 10);
        return n >= min && n <= max;
      }, `Số nguyên ${min}–${max}`),
  ]);
}

const aiFloat01 = z.union([
  z.literal(''),
  z
    .string()
    .max(24)
    .refine((s) => {
      const n = Number.parseFloat(s.trim());
      return Number.isFinite(n) && n >= 0 && n <= 1;
    }, 'Số thực từ 0 đến 1'),
]);

function aiFloatSec(min: number, max: number) {
  return z.union([
    z.literal(''),
    z
      .string()
      .max(24)
      .refine((s) => {
        const n = Number.parseFloat(s.trim());
        return Number.isFinite(n) && n >= min && n <= max;
      }, `Số giây ${min}–${max}`),
  ]);
}

const patchSchema = z
  .object({
    app_title: z.union([z.literal(''), z.string().min(1).max(200)]).optional(),
    cors_origin: z.union([z.literal(''), z.string().min(1).max(4000)]).optional(),
    ai_service_url: z.union([z.literal(''), urlHttp]).optional(),
    jwt_access_expires: z.union([z.literal(''), jwtDuration]).optional(),
    jwt_refresh_expires: z.union([z.literal(''), jwtDuration]).optional(),
    minio_endpoint: z.union([z.literal(''), endpoint]).optional(),
    minio_bucket_snapshots: z.union([z.literal(''), bucketName]).optional(),
    minio_bucket_enrollment: z.union([z.literal(''), bucketName]).optional(),
    minio_bucket_face_training: z.union([z.literal(''), bucketName]).optional(),
    minio_bucket_models: z.union([z.literal(''), bucketName]).optional(),
    enrollment_min_images: aiInt(1, 30).optional(),
    enrollment_min_embeddings: aiInt(1, 30).optional(),
    num_inference_workers: aiInt(1, 32).optional(),
    pipeline_fps: aiInt(1, 120).optional(),
    yolo_person_conf_threshold: aiFloat01.optional(),
    reid_timeout_seconds: aiInt(1, 600).optional(),
    reid_similarity_threshold: aiFloat01.optional(),
    interval_face: aiInt(0, 120).optional(),
    face_det_threshold: aiFloat01.optional(),
    face_match_threshold: aiFloat01.optional(),
    face_confirm_threshold: aiFloat01.optional(),
    face_instant_threshold: aiFloat01.optional(),
    face_fast_threshold: aiFloat01.optional(),
    face_confirm_min_votes: aiInt(1, 50).optional(),
    stranger_mark_min_votes: aiInt(1, 100).optional(),
    stranger_dedup_threshold: aiFloat01.optional(),
    stranger_dedup_body_threshold: aiFloat01.optional(),
    stranger_face_weak_below: aiFloat01.optional(),
    max_reid_persons: aiInt(1, 10).optional(),
    bytetrack_high_thresh: aiFloat01.optional(),
    bytetrack_low_thresh: aiFloat01.optional(),
    bytetrack_new_track_thresh: aiFloat01.optional(),
    bytetrack_buffer: aiInt(1, 300).optional(),
    bytetrack_match_thresh: aiFloat01.optional(),
    local_track_min_confirm_sec: aiFloatSec(0.1, 120).optional(),
    local_track_max_convert_lost: aiFloatSec(0.1, 120).optional(),
    local_track_max_lost_sec: aiFloatSec(0.1, 600).optional(),
    local_track_max_tentative_sec: aiFloatSec(0.1, 120).optional(),
  })
  .strict();

export function parseSettingsPatch(body: unknown): Partial<Record<SettingKey, string>> {
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    const detail = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new AppError(detail || 'Validation failed', 422, 'VALIDATION_ERROR');
  }
  const out: Partial<Record<SettingKey, string>> = {};
  for (const k of SETTING_KEYS) {
    const v = parsed.data[k as keyof typeof parsed.data];
    if (v !== undefined) out[k] = v;
  }
  return out;
}
