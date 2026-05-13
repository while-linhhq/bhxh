import { http } from '@/services/httpClient';
import type { SubjectVisit } from '../types/trace.types';

export async function getJourney(identityId: string, date: string): Promise<SubjectVisit[]> {
  const { data } = await http.get(`/api/trace/subjects/${identityId}/journey`, { params: { date } });
  return data.data.journey;
}

export async function getLiveView(): Promise<SubjectVisit[]> {
  const { data } = await http.get('/api/trace/cameras/live');
  return data.data;
}

export async function getStrangers(date?: string): Promise<SubjectVisit[]> {
  const { data } = await http.get('/api/trace/strangers', { params: date ? { date } : undefined });
  return data.data;
}

export async function getLongStayAlerts(thresholdMinutes?: number): Promise<SubjectVisit[]> {
  const { data } = await http.get('/api/trace/alerts/long-stay', { params: { threshold_minutes: thresholdMinutes ?? 10 } });
  return data.data;
}
