import { http } from '@/services/httpClient';
import { asArray } from '@/utils/as-array';
import type { AttendanceRecord } from '../types/attendance.types';
import type { AttendanceDetailPayload } from '../types/attendance-detail.types';

type ListBody = { success?: boolean; data?: unknown; date?: string };

export async function listAttendance(params?: { date?: string; employeeId?: string; status?: string }): Promise<AttendanceRecord[]> {
  const { data } = await http.get<ListBody>('/api/attendance', { params });
  return asArray<AttendanceRecord>(data?.data);
}

export async function getAttendanceDetail(id: string): Promise<AttendanceDetailPayload> {
  const { data } = await http.get<{ success: boolean; data: AttendanceDetailPayload }>(
    `/api/attendance/${id}/detail`,
  );
  return data.data;
}

export async function todayAttendance(): Promise<{ data: AttendanceRecord[]; date: string }> {
  const { data } = await http.get<ListBody>('/api/attendance/today');
  return {
    data: asArray<AttendanceRecord>(data?.data),
    date: typeof data?.date === 'string' ? data.date : '',
  };
}
