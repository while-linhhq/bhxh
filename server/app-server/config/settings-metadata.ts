import type { SettingKey } from './settings-keys.js';

export type SettingCategory = 'app' | 'security' | 'integrations' | 'storage' | 'ai';

export interface SettingFieldMeta {
  key: SettingKey;
  label: string;
  hint: string;
  category: SettingCategory;
  envVar: string;
}

export const SETTINGS_FIELD_META: readonly SettingFieldMeta[] = [
  {
    key: 'app_title',
    label: 'Tên hiển thị ứng dụng',
    hint: 'Tiêu đề trình duyệt & branding (tương đương VITE_APP_TITLE).',
    category: 'app',
    envVar: 'VITE_APP_TITLE',
  },
  {
    key: 'cors_origin',
    label: 'CORS allowed origins',
    hint: 'Danh sách origin cách nhau bởi dấu phẩy. Để trống = dùng biến môi trường CORS_ORIGIN khi khởi động.',
    category: 'security',
    envVar: 'CORS_ORIGIN',
  },
  {
    key: 'jwt_access_expires',
    label: 'Thời hạn access token',
    hint: 'Định dạng thời gian JWT (vd. 15m, 1h, 7d). Tương đương JWT_EXPIRES_IN.',
    category: 'security',
    envVar: 'JWT_EXPIRES_IN',
  },
  {
    key: 'jwt_refresh_expires',
    label: 'Thời hạn refresh token',
    hint: 'Tương đương JWT_REFRESH_EXPIRES_IN.',
    category: 'security',
    envVar: 'JWT_REFRESH_EXPIRES_IN',
  },
  {
    key: 'ai_service_url',
    label: 'URL AI service',
    hint: 'Base URL FastAPI ai-server (AI_SERVICE_URL).',
    category: 'integrations',
    envVar: 'AI_SERVICE_URL',
  },
  {
    key: 'enrollment_min_images',
    label: 'Đăng ký khuôn mặt — tối thiểu số ảnh tải lên',
    hint: 'Số file ảnh tối thiểu mỗi lần enroll (trước đây cố định 5). Phải ≥ “tối thiểu embedding đạt chất lượng”.',
    category: 'ai',
    envVar: 'ENROLLMENT_MIN_IMAGES',
  },
  {
    key: 'enrollment_min_embeddings',
    label: 'Đăng ký khuôn mặt — tối thiểu ảnh có embedding đạt chất lượng',
    hint: 'Sau khi phát hiện khuôn mặt/lọc chất lượng, cần ít nhất N embedding (mặc định 3).',
    category: 'ai',
    envVar: 'ENROLLMENT_MIN_EMBEDDINGS',
  },
  {
    key: 'num_inference_workers',
    label: 'Số worker suy luận (GPU pool)',
    hint: 'NUM_INFERENCE_WORKERS. Thay đổi trong DB: cần khởi động lại ai-server để áp dụng.',
    category: 'ai',
    envVar: 'NUM_INFERENCE_WORKERS',
  },
  {
    key: 'body_track_fps',
    label: 'Body track FPS (chuẩn hóa theo camera)',
    hint: 'BODY_TRACK_FPS — tần suất chuẩn so với FPS camera; dùng cùng face_recog_fps.',
    category: 'ai',
    envVar: 'BODY_TRACK_FPS',
  },
  {
    key: 'face_recog_fps',
    label: 'Face recognition FPS (tương đối)',
    hint: 'FACE_RECOG_FPS — phải ≤ body_track_fps (chia tỉ lệ chạy nhận diện mặt).',
    category: 'ai',
    envVar: 'FACE_RECOG_FPS',
  },
  {
    key: 'reid_timeout_seconds',
    label: 'Re-ID — cửa sổ thời gian (giây)',
    hint: 'REID_TIMEOUT_SECONDS.',
    category: 'ai',
    envVar: 'REID_TIMEOUT_SECONDS',
  },
  {
    key: 'reid_similarity_threshold',
    label: 'Re-ID — ngưỡng cosine similarity',
    hint: 'REID_SIMILARITY_THRESHOLD (0–1).',
    category: 'ai',
    envVar: 'REID_SIMILARITY_THRESHOLD',
  },
  {
    key: 'face_match_threshold',
    label: 'Nhận diện — ngưỡng vote khớp employee',
    hint: 'FACE_MATCH_THRESHOLD (0–1).',
    category: 'ai',
    envVar: 'FACE_MATCH_THRESHOLD',
  },
  {
    key: 'face_confirm_threshold',
    label: 'Nhận diện — ngưỡng xác nhận employee',
    hint: 'FACE_CONFIRM_THRESHOLD (0–1).',
    category: 'ai',
    envVar: 'FACE_CONFIRM_THRESHOLD',
  },
  {
    key: 'face_confirm_min_votes',
    label: 'Nhận diện — số vote tối thiểu để xác nhận',
    hint: 'FACE_CONFIRM_MIN_VOTES.',
    category: 'ai',
    envVar: 'FACE_CONFIRM_MIN_VOTES',
  },
  {
    key: 'minio_endpoint',
    label: 'MinIO endpoint',
    hint: 'host:port API S3 (MINIO_ENDPOINT). Lưu trong DB để tham chiếu; secret vẫn chỉ trong .env.',
    category: 'storage',
    envVar: 'MINIO_ENDPOINT',
  },
  {
    key: 'minio_bucket_snapshots',
    label: 'Bucket snapshots',
    hint: 'MINIO_BUCKET_SNAPSHOTS',
    category: 'storage',
    envVar: 'MINIO_BUCKET_SNAPSHOTS',
  },
  {
    key: 'minio_bucket_enrollment',
    label: 'Bucket face-enrollment',
    hint: 'MINIO_BUCKET_ENROLLMENT',
    category: 'storage',
    envVar: 'MINIO_BUCKET_ENROLLMENT',
  },
  {
    key: 'minio_bucket_face_training',
    label: 'Bucket face-training',
    hint: 'MINIO_BUCKET_FACE_TRAINING',
    category: 'storage',
    envVar: 'MINIO_BUCKET_FACE_TRAINING',
  },
  {
    key: 'minio_bucket_models',
    label: 'Bucket model-registry',
    hint: 'MINIO_BUCKET_MODELS',
    category: 'storage',
    envVar: 'MINIO_BUCKET_MODELS',
  },
];
