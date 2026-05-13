import { http } from '@/services/httpClient';
import type { AttendanceRecord } from '../types/attendance.types';

export async function listAttendance(params?: { date?: string; employeeId?: string; status?: string }): Promise<AttendanceRecord[]> {
  const { data } = await http.get('/api/attendance', { params });
  return data.data;
}

export async function todayAttendance(): Promise<{ data: AttendanceRecord[]; date: string }> {
  const { data } = await http.get('/api/attendance/today');
  return data;
}
