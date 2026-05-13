import axios from 'axios';
import type { AxiosInstance } from 'axios';
import FormData from 'form-data';

import { env } from '../config/env.js';

const aiHttp: AxiosInstance = axios.create({
  baseURL: env.aiServiceUrl,
  timeout: 30_000,
});

export async function enrollEmployee(employeeId: string, files: Array<{ buffer: Buffer; originalname: string; mimetype: string }>): Promise<{ success: boolean; embeddings_used: number }> {
  const form = new FormData();
  for (const f of files) {
    form.append('files', f.buffer, { filename: f.originalname, contentType: f.mimetype });
  }
  const { data } = await aiHttp.post(`/internal/enrollment/employees/${employeeId}`, form, {
    headers: form.getHeaders(),
  });
  return data;
}

export async function removeEnrollment(employeeId: string): Promise<void> {
  await aiHttp.delete(`/internal/enrollment/employees/${employeeId}`);
}

export async function startCamera(cameraId: string, rtspUrl: string, name: string): Promise<void> {
  await aiHttp.post(`/internal/cameras/${cameraId}/start`, { rtsp_url: rtspUrl, name });
}

export async function stopCamera(cameraId: string): Promise<void> {
  await aiHttp.post(`/internal/cameras/${cameraId}/stop`);
}

export async function getCamerasStatus(): Promise<{ cameras: Array<{ camera_id: string; alive: boolean }> }> {
  const { data } = await aiHttp.get('/internal/cameras/status');
  return data;
}
