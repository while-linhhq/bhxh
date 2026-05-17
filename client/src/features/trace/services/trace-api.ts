import { http } from '@/services/httpClient';
import { asArray } from '@/utils/as-array';
import type { SubjectVisit } from '../types/trace.types';

export async function getJourney(identityId: string, date: string): Promise<SubjectVisit[]> {
  const { data } = await http.get(`/api/trace/subjects/${identityId}/journey`, { params: { date } });
  return asArray<SubjectVisit>(data?.data?.journey);
}

export async function getLiveView(): Promise<SubjectVisit[]> {
  const { data } = await http.get('/api/trace/cameras/live');
  return asArray<SubjectVisit>(data?.data);
}

export async function getStrangers(date?: string): Promise<SubjectVisit[]> {
  const { data } = await http.get('/api/trace/strangers', { params: date ? { date } : undefined });
  return asArray<SubjectVisit>(data?.data);
}

export async function getLongStayAlerts(thresholdMinutes?: number): Promise<SubjectVisit[]> {
  const { data } = await http.get('/api/trace/alerts/long-stay', { params: { threshold_minutes: thresholdMinutes ?? 10 } });
  return asArray<SubjectVisit>(data?.data);
}
