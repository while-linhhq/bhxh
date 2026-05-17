import type { SettingKey } from './settings-keys.js';

export type SettingCategory = 'app' | 'security' | 'integrations' | 'storage' | 'ai' | 'tracking';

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
    key: 'pipeline_fps',
    label: 'Pipeline FPS (capture + AI)',
    hint: 'PIPELINE_FPS — số frame/giây qua pipeline (capture, YOLO, face, Re-ID). Độ phân giải frame: INFERENCE_MAX_WIDTH trong ai-server .env (0 = full RTSP).',
    category: 'ai',
    envVar: 'PIPELINE_FPS',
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
    key: 'combined_reid_threshold',
    label: 'ReID kết hợp — ngưỡng tổng hợp (appearance + skeleton)',
    hint: 'COMBINED_REID_THRESHOLD (0–1). Áp dụng trong ~15 giây, không cần khởi động lại.',
    category: 'ai',
    envVar: 'COMBINED_REID_THRESHOLD',
  },
  {
    key: 'skeleton_weight',
    label: 'ReID — trọng số skeleton trong combined score',
    hint: 'SKELETON_WEIGHT (0–1). 0 = chỉ appearance, 1 = chỉ skeleton. Áp dụng trong ~15 giây.',
    category: 'ai',
    envVar: 'SKELETON_WEIGHT',
  },
  {
    key: 'handoff_skeleton_threshold',
    label: 'Handoff — ngưỡng skeleton khi chuyển camera',
    hint: 'HANDOFF_SKELETON_THRESHOLD (0–1). Skeleton similarity tối thiểu để nhận handoff token. Áp dụng trong ~15 giây.',
    category: 'ai',
    envVar: 'HANDOFF_SKELETON_THRESHOLD',
  },
  {
    key: 'face_quality_threshold',
    label: 'Nhận diện — ngưỡng chất lượng khuôn mặt',
    hint: 'FACE_QUALITY_THRESHOLD (0–1). Khuôn mặt có chất lượng thấp hơn ngưỡng này sẽ bị bỏ qua. Áp dụng trong ~15 giây.',
    category: 'ai',
    envVar: 'FACE_QUALITY_THRESHOLD',
  },
  {
    key: 'max_reid_persons',
    label: 'ReID — số người tối đa xử lý mỗi frame',
    hint: 'MAX_REID_PERSONS (1–10). Giới hạn số người được ReID trong một frame để tiết kiệm GPU. Áp dụng trong ~15 giây.',
    category: 'ai',
    envVar: 'MAX_REID_PERSONS',
  },
  {
    key: 'skeleton_conf_threshold',
    label: 'Skeleton — ngưỡng confidence keypoint',
    hint: 'SKELETON_CONF_THRESHOLD (0–1). Keypoint có confidence thấp hơn ngưỡng này sẽ bị loại khi tính skeleton descriptor. Áp dụng trong ~15 giây.',
    category: 'ai',
    envVar: 'SKELETON_CONF_THRESHOLD',
  },
  {
    key: 'bytetrack_high_thresh',
    label: 'ByteTrack — high detection threshold',
    hint: 'BYTETRACK_HIGH_THRESH (0–1). Phát hiện người có confidence ≥ ngưỡng này mới vào pool chính. Yêu cầu dừng và khởi động lại camera.',
    category: 'tracking',
    envVar: 'BYTETRACK_HIGH_THRESH',
  },
  {
    key: 'bytetrack_low_thresh',
    label: 'ByteTrack — low detection threshold',
    hint: 'BYTETRACK_LOW_THRESH (0–1). Phát hiện trong khoảng [low, high) dùng cho track recovery. Yêu cầu dừng và khởi động lại camera.',
    category: 'tracking',
    envVar: 'BYTETRACK_LOW_THRESH',
  },
  {
    key: 'bytetrack_new_track_thresh',
    label: 'ByteTrack — new track threshold',
    hint: 'BYTETRACK_NEW_TRACK_THRESH (0–1). Ngưỡng confidence để khởi tạo track mới. Yêu cầu dừng và khởi động lại camera.',
    category: 'tracking',
    envVar: 'BYTETRACK_NEW_TRACK_THRESH',
  },
  {
    key: 'bytetrack_buffer',
    label: 'ByteTrack — track buffer (frames)',
    hint: 'BYTETRACK_BUFFER (1–300). Số frame giữ track khi mất phát hiện trước khi xóa. Yêu cầu dừng và khởi động lại camera.',
    category: 'tracking',
    envVar: 'BYTETRACK_BUFFER',
  },
  {
    key: 'bytetrack_match_thresh',
    label: 'ByteTrack — IoU match threshold',
    hint: 'BYTETRACK_MATCH_THRESH (0–1). Ngưỡng IoU để ghép detection với track hiện có. Yêu cầu dừng và khởi động lại camera.',
    category: 'tracking',
    envVar: 'BYTETRACK_MATCH_THRESH',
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
