import { http } from '@/services/httpClient';
import type {
  Stranger,
  StrangerReference,
  StrangerReferencesResponse,
  StrangersResponse,
} from '../types/stranger.types';

export async function getStrangersList(params?: {
  resolved?: boolean;
  limit?: number;
  offset?: number;
}): Promise<{ data: Stranger[]; total: number }> {
  const res = await http.get<StrangersResponse>('/api/strangers', { params });
  return { data: res.data.data, total: res.data.pagination.total };
}

export async function resolveStranger(id: string, note?: string): Promise<Stranger> {
  const res = await http.patch<{ success: boolean; data: Stranger }>(
    `/api/strangers/${id}/resolve`,
    { note },
  );
  return res.data.data;
}

export async function getStrangerReferences(strangerId: string): Promise<StrangerReference[]> {
  const res = await http.get<StrangerReferencesResponse>(
    `/api/strangers/${strangerId}/references`,
  );
  return res.data.data;
}

export async function deleteStrangerReference(
  strangerId: string,
  refId: string,
): Promise<void> {
  await http.delete(`/api/strangers/${strangerId}/references/${refId}`);
}
