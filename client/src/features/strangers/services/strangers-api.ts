import { http } from '@/services/httpClient';
import type {
  ConfirmStrangerResult,
  Stranger,
  StrangerReference,
  StrangerReferencesResponse,
  StrangersResponse,
} from '../types/stranger.types';

export async function getStrangersList(params?: {
  resolved?: boolean;
  limit?: number;
  offset?: number;
  date?: string;
  cameraId?: string;
}): Promise<{ data: Stranger[]; total: number }> {
  const res = await http.get<StrangersResponse>('/api/strangers', { params });
  return { data: res.data.data, total: res.data.pagination.total };
}

export async function deleteStranger(id: string): Promise<void> {
  await http.delete(`/api/strangers/${id}`);
}

export async function confirmStrangerAsEmployee(
  strangerId: string,
  employeeId: string,
): Promise<ConfirmStrangerResult> {
  const res = await http.post<{ success: boolean; data: ConfirmStrangerResult }>(
    `/api/strangers/${strangerId}/confirm`,
    { employeeId },
  );
  return res.data.data;
}

export async function resolveStranger(id: string, note?: string): Promise<Stranger> {
  const res = await http.patch<{ success: boolean; data: Stranger }>(
    `/api/strangers/${id}/resolve`,
    { note },
  );
  return res.data.data;
}

export async function getStrangerReferences(
  strangerId: string,
  params?: { date?: string },
): Promise<StrangerReference[]> {
  const res = await http.get<StrangerReferencesResponse>(
    `/api/strangers/${strangerId}/references`,
    { params },
  );
  return res.data.data;
}

export async function deleteStrangerReference(
  strangerId: string,
  refId: string,
): Promise<void> {
  await http.delete(`/api/strangers/${strangerId}/references/${refId}`);
}
