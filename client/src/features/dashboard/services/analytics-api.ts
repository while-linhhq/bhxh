import { http } from '@/services/httpClient';
import type { DashboardAnalytics } from '../types/analytics.types';

interface ApiResp<T> { success: boolean; data: T }

export async function fetchDayAnalytics(date: string): Promise<DashboardAnalytics> {
  const { data } = await http.get<ApiResp<DashboardAnalytics>>('/api/analytics/dashboard', {
    params: { period: 'day', date },
  });
  return data.data;
}

export async function fetchMonthAnalytics(month: string): Promise<DashboardAnalytics> {
  const { data } = await http.get<ApiResp<DashboardAnalytics>>('/api/analytics/dashboard', {
    params: { period: 'month', month },
  });
  return data.data;
}

export async function fetchYearAnalytics(year: number): Promise<DashboardAnalytics> {
  const { data } = await http.get<ApiResp<DashboardAnalytics>>('/api/analytics/dashboard', {
    params: { period: 'year', year },
  });
  return data.data;
}
