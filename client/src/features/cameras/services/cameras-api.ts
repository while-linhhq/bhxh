import { http } from '@/services/httpClient';
import { asArray } from '@/utils/as-array';
import type { Camera } from '../types/camera.types';

export interface CameraPipelineStatus {
  camera_id: string;
  alive: boolean;
  capture_fps?: number;
  inference_fps?: number;
}

export async function getCamerasStatus(): Promise<CameraPipelineStatus[]> {
  const { data } = await http.get<{ success: boolean; data: { cameras?: CameraPipelineStatus[] } }>(
    '/api/cameras/status',
  );
  return asArray<CameraPipelineStatus>(data?.data?.cameras);
}

export async function listCameras(): Promise<Camera[]> {
  const { data } = await http.get('/api/cameras');
  return asArray<Camera>(data.data);
}

export interface CreateCameraPayload {
  name: string;
  rtspUrl: string;
  location?: string;
  zone?: string;
}
export async function createCamera(payload: CreateCameraPayload): Promise<Camera> {
  const { data } = await http.post('/api/cameras', payload);
  return data.data;
}

export interface UpdateCameraPayload {
  name?: string;
  rtspUrl?: string;
  location?: string;
  zone?: string;
  isActive?: boolean;
}

export async function getCamera(id: string): Promise<Camera> {
  const { data } = await http.get(`/api/cameras/${id}`);
  return data.data;
}

export async function updateCamera(id: string, payload: UpdateCameraPayload): Promise<Camera> {
  const { data } = await http.put(`/api/cameras/${id}`, payload);
  return data.data;
}

export async function deleteCamera(id: string): Promise<void> {
  await http.delete(`/api/cameras/${id}`);
}

export async function startCamera(id: string): Promise<void> {
  await http.post(`/api/cameras/${id}/start`);
}

export async function stopCamera(id: string): Promise<void> {
  await http.post(`/api/cameras/${id}/stop`);
}

export async function setDebugPreview(id: string, enabled: boolean): Promise<void> {
  await http.post(`/api/cameras/${id}/debug-preview`, { enabled });
}
