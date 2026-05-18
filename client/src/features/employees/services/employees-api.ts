import { http } from '@/services/httpClient';
import { asArray } from '@/utils/as-array';
import type { Employee } from '../types/employee.types';

export async function listEmployees(): Promise<Employee[]> {
  const { data } = await http.get('/api/employees');
  return asArray<Employee>(data.data);
}

export async function getEmployee(id: string): Promise<Employee> {
  const { data } = await http.get(`/api/employees/${id}`);
  return data.data;
}

export interface CreateEmployeePayload {
  fullName: string;
  department?: string;
  position?: string;
  roleId?: string | null;
}
export async function createEmployee(payload: CreateEmployeePayload): Promise<Employee> {
  const { data } = await http.post('/api/employees', payload);
  return data.data;
}

export interface UpdateEmployeePayload { fullName?: string; department?: string; position?: string; isActive?: boolean; roleId?: string | null; }
export async function updateEmployee(id: string, payload: UpdateEmployeePayload): Promise<Employee> {
  const { data } = await http.put(`/api/employees/${id}`, payload);
  return data.data;
}

export async function deleteEmployee(id: string): Promise<void> {
  await http.delete(`/api/employees/${id}`);
}

export async function enrollEmployee(id: string, files: FileList): Promise<{ embeddings_used: number }> {
  const form = new FormData();
  for (const file of Array.from(files)) form.append('files', file);
  const { data } = await http.post(`/api/employees/${id}/enroll`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
  return data.data;
}

export async function removeEnrollment(id: string): Promise<void> {
  await http.delete(`/api/employees/${id}/enrollment`);
}
