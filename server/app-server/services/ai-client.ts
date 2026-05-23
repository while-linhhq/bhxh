import axios from 'axios';
import type { AxiosInstance } from 'axios';
import FormData from 'form-data';

import { env } from '../config/env.js';
import { getSettingsSnapshot } from './settings-cache.js';
import { AppError } from '../utils/app-error.js';

const aiHttp: AxiosInstance = axios.create({
  baseURL: env.aiServiceUrl,
  timeout: 30_000,
});

aiHttp.interceptors.request.use((config) => {
  config.baseURL = getSettingsSnapshot().aiServiceUrl;
  return config;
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

export interface VerifyEnrollmentAiPayload {
  success: boolean;
  employeeId: string;
  matchThreshold: number;
  images: Array<{
    filename: string;
    ok: boolean;
    error?: string;
    facesDetected?: number;
    bestFaceQuality?: number;
    bbox?: number[];
    enrolledTemplatePresent?: boolean;
    similarityScore?: number | null;
    similaritySource?: 'enrolled_template' | 'qdrant_rank' | null;
    isEmployeeMatch?: boolean;
    matchThreshold?: number;
    pipelineIdentifiedId?: string | null;
    pipelineBestMatch?: { identityId: string; score: number } | null;
    qdrantTop5?: Array<{ identityId: string; score: number }>;
  }>;
}

export async function verifyEnrollmentRemote(
  employeeId: string,
  files: Array<{ buffer: Buffer; originalname: string; mimetype: string }>,
): Promise<VerifyEnrollmentAiPayload> {
  const form = new FormData();
  for (const f of files) {
    form.append('files', f.buffer, { filename: f.originalname, contentType: f.mimetype });
  }
  const { data } = await aiHttp.post(`/internal/enrollment/employees/${employeeId}/verify`, form, {
    headers: form.getHeaders(),
    timeout: 120_000,
  });
  return data as VerifyEnrollmentAiPayload;
}

export async function startCamera(cameraId: string, rtspUrl: string, name: string): Promise<void> {
  await aiHttp.post(`/internal/cameras/${cameraId}/start`, { rtsp_url: rtspUrl, name });
}

export async function stopCamera(cameraId: string): Promise<void> {
  await aiHttp.post(`/internal/cameras/${cameraId}/stop`);
}

export interface CameraPipelineStatus {
  camera_id: string;
  alive: boolean;
  capture_fps?: number;
  inference_fps?: number;
}

export async function getCamerasStatus(): Promise<{ cameras: CameraPipelineStatus[] }> {
  const { data } = await aiHttp.get<{ cameras: CameraPipelineStatus[] }>('/internal/cameras/status');
  return data;
}

export async function deleteStrangerReferencePoints(referenceId: string): Promise<void> {
  await aiHttp.delete(`/internal/strangers/references/${referenceId}`);
}

export async function deleteStrangerVectors(strangerId: string): Promise<void> {
  await aiHttp.delete(`/internal/strangers/${strangerId}`);
}

export interface AugmentEnrollmentResult {
  success: boolean;
  embeddings_added: number;
  images_saved: number;
  had_prior_template: boolean;
  existing_weight: number;
}

export async function augmentEmployeeEnrollment(
  employeeId: string,
  files: Array<{ buffer: Buffer; originalname: string; mimetype: string }>,
): Promise<AugmentEnrollmentResult> {
  const form = new FormData();
  for (const f of files) {
    form.append('files', f.buffer, { filename: f.originalname, contentType: f.mimetype });
  }
  const { data } = await aiHttp.post<AugmentEnrollmentResult>(
    `/internal/enrollment/employees/${employeeId}/augment`,
    form,
    { headers: form.getHeaders(), timeout: 120_000 },
  );
  return data;
}

export async function setDebugPreview(cameraId: string, enabled: boolean): Promise<void> {
  try {
    await aiHttp.post(`/internal/cameras/${cameraId}/debug-preview`, { enabled });
  } catch (err) {
    if (axios.isAxiosError(err) && err.response?.status === 404) {
      if (!enabled) {
        return;
      }
      throw new AppError(
        'AI server does not expose debug preview API — restart ai-server after updating code',
        502,
        'AI_DEBUG_PREVIEW_UNAVAILABLE',
      );
    }
    throw err;
  }
}
