import { http } from '@/services/httpClient';
import { asArray } from '@/utils/as-array';
import type { Role } from '../types/role.types';

export async function listRoles(): Promise<Role[]> {
  const { data } = await http.get('/api/roles');
  return asArray<Role>(data.data);
}

export async function getRole(id: string): Promise<Role> {
  const { data } = await http.get(`/api/roles/${id}`);
  return data.data as Role;
}

export interface CreateRolePayload {
  name: string;
  description?: string;
}

export async function createRole(payload: CreateRolePayload): Promise<Role> {
  const { data } = await http.post('/api/roles', payload);
  return data.data as Role;
}

export interface UpdateRolePayload {
  name?: string;
  description?: string | null;
  isActive?: boolean;
}

export async function updateRole(id: string, payload: UpdateRolePayload): Promise<Role> {
  const { data } = await http.put(`/api/roles/${id}`, payload);
  return data.data as Role;
}

export async function deleteRole(id: string): Promise<void> {
  await http.delete(`/api/roles/${id}`);
}
