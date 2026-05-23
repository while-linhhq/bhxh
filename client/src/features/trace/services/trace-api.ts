import { http } from '@/services/httpClient';
import { asArray } from '@/utils/as-array';
import type {
  JourneyResponse,
  LivePresenceRow,
  LivePresenceSummary,
  SubjectVisit,
} from '../types/trace.types';

export async function getJourney(
  identityId: string,
  date: string,
  identityType?: 'employee' | 'stranger',
): Promise<JourneyResponse> {
  const { data } = await http.get<{ success: boolean; data: JourneyResponse }>(
    `/api/trace/subjects/${identityId}/journey`,
    { params: { date, identityType } },
  );
  return data.data;
}

export interface LivePresenceResponse {
  summary: LivePresenceSummary;
  items: LivePresenceRow[];
}

export async function getLiveView(params?: {
  identityType?: 'employee' | 'stranger' | 'unknown' | 'strangers';
  cameraId?: string;
}): Promise<LivePresenceResponse> {
  const { data } = await http.get<{ success: boolean; data: LivePresenceResponse }>(
    '/api/live/presence',
    { params },
  );
  const payload = data.data;
  return {
    summary: payload.summary,
    items: asArray<LivePresenceRow>(payload.items),
  };
}

export async function getTraceStrangers(params?: {
  date?: string;
  identityType?: 'stranger' | 'unknown';
  cameraId?: string;
  include_unknown?: boolean;
}): Promise<SubjectVisit[]> {
  const { data } = await http.get('/api/trace/strangers', { params });
  return asArray<SubjectVisit>(data?.data);
}

export async function deleteSubjectVisit(id: string): Promise<void> {
  await http.delete(`/api/trace/visits/${id}`);
}

export async function getLongStayAlerts(thresholdMinutes?: number): Promise<SubjectVisit[]> {
  const { data } = await http.get('/api/trace/alerts/long-stay', {
    params: { threshold_minutes: thresholdMinutes ?? 10 },
  });
  return asArray<SubjectVisit>(data?.data);
}

/** @deprecated Use getTraceStrangers */
export async function getStrangers(date?: string): Promise<SubjectVisit[]> {
  return getTraceStrangers(date ? { date } : undefined);
}
