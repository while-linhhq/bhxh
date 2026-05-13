import type { AdminSettingRow } from '../services/settings-api';

export type { AdminSettingRow };

export const SETTINGS_CATEGORY_LABEL: Record<AdminSettingRow['category'], string> = {
  app: 'Ứng dụng',
  security: 'Bảo mật & CORS',
  integrations: 'Tích hợp',
  storage: 'MinIO / lưu trữ',
  ai: 'AI — suy luận & đăng ký khuôn mặt',
};
