import { http } from '@/services/httpClient';
import type { Camera } from '../types/camera.types';

export async function listCameras(): Promise<Camera[]> {
  const { data } = await http.get('/api/cameras');
  return data.data;
}

export interface CreateCameraPayload { id: string; name: string; rtspUrl: string; location?: string; zone?: string; }
export async function createCamera(payload: CreateCameraPayload): Promise<Camera> {
  const { data } = await http.post('/api/cameras', payload);
  return data.data;
}

export async function startCamera(id: string): Promise<void> {
  await http.post(`/api/cameras/${id}/start`);
}

export async function stopCamera(id: string): Promise<void> {
  await http.post(`/api/cameras/${id}/stop`);
}
