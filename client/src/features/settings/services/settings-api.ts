import axios from 'axios';

import { http } from '@/services/httpClient';

const PUBLIC_BASE = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000';

export interface PublicSettingsDto {
  appTitle: string;
  enrollmentMinImages: number;
  enrollmentMinEmbeddings: number;
}

export async function fetchPublicSettings(): Promise<PublicSettingsDto> {
  const { data } = await axios.get<{ success: boolean; data: PublicSettingsDto }>(
    `${PUBLIC_BASE}/api/settings/public`,
  );
  return data.data;
}

export interface AdminSettingRow {
  key: string;
  category:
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
  section: string;
  envVar: string;
  valueType:
    | 'string'
    | 'int'
    | 'float01'
    | 'floatSec'
    | 'url'
    | 'duration'
    | 'cors'
    | 'endpoint'
    | 'bucket';
  applyMode:
    | 'immediate'
    | 'ai_cache'
    | 'ai_restart'
    | 'camera_restart'
    | 'app_restart';
  dbValue: string | null;
  effectiveValue: string;
}

export async function listAdminSettings(): Promise<AdminSettingRow[]> {
  const { data } = await http.get<{ success: boolean; data: AdminSettingRow[] }>('/api/settings');
  return Array.isArray(data.data) ? data.data : [];
}

export async function patchAdminSettings(
  body: Partial<Record<string, string>>,
): Promise<AdminSettingRow[]> {
  const { data } = await http.patch<{ success: boolean; data: AdminSettingRow[] }>(
    '/api/settings',
    body,
  );
  return Array.isArray(data.data) ? data.data : [];
}
