import type { Request, Response } from 'express';
import { z } from 'zod';

import * as aiClient from '../services/ai-client.js';
import {
  addCameraStatsSseClient,
  type CameraStatsSsePayload,
} from '../services/camera-stats-sse.js';
import * as camerasService from '../services/cameras.service.js';
import { db } from '../services/db.js';
import { redis } from '../services/redis.js';
import { AppError, asyncHandler } from '../utils/app-error.js';
import { param } from '../utils/params.js';
import { createCameraSchema, updateCameraSchema } from '../validators/camera.validator.js';

const TOPOLOGY_KEY = 'camera_topology';

const transitSchema = z.object({
  min_transit_sec: z.number().int().min(0).max(3600),
  max_transit_sec: z.number().int().min(1).max(3600),
});

const topologySchema = z.record(z.string(), z.record(z.string(), transitSchema));

const LIVE_CAMERA_STATS_KEY = 'bhxh:v1:live:camera_stats';

function normalizeStatsPayload(raw: unknown): CameraStatsSsePayload | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as { cameras?: unknown; timestamp?: unknown };
  if (!Array.isArray(obj.cameras)) return null;
  return {
    cameras: obj.cameras.map((row) => {
      const r = row as Record<string, unknown>;
      return {
        camera_id: String(r.camera_id ?? ''),
        capture_fps: Number(r.capture_fps) || 0,
        inference_fps: Number(r.inference_fps) || 0,
        alive: Boolean(r.alive),
      };
    }).filter((r) => r.camera_id),
    timestamp: typeof obj.timestamp === 'number' ? obj.timestamp : Date.now() / 1000,
  };
}

async function loadInitialCameraStats(): Promise<CameraStatsSsePayload | null> {
  try {
    const cached = await redis.get(LIVE_CAMERA_STATS_KEY);
    if (cached) {
      const parsed = normalizeStatsPayload(JSON.parse(cached));
      if (parsed) return parsed;
    }
  } catch {
    /* fall through */
  }

  try {
    const ai = await aiClient.getCamerasStatus();
    if (!ai.cameras?.length) return null;
    return {
      cameras: ai.cameras.map((c) => ({
        camera_id: c.camera_id,
        capture_fps: c.capture_fps ?? 0,
        inference_fps: c.inference_fps ?? 0,
        alive: c.alive,
      })),
      timestamp: Date.now() / 1000,
    };
  } catch {
    return null;
  }
}

export const list = asyncHandler(async (_req: Request, res: Response) => {
  const cameras = await camerasService.listCameras();

  // Merge with real AI-server status so isActive reflects actual pipeline state,
  // not stale DB value (e.g. after AI server restart).
  try {
    const aiStatus = await aiClient.getCamerasStatus();
    const aliveSet = new Set(
      aiStatus.cameras.filter((c) => c.alive).map((c) => c.camera_id),
    );

    // Sync any stale DB flags in the background — fire-and-forget.
    for (const cam of cameras) {
      const reallyActive = aliveSet.has(cam.id);
      if (cam.isActive !== reallyActive) {
        camerasService.updateCamera(cam.id, { isActive: reallyActive }).catch(() => {});
      }
    }

    const data = cameras.map((cam) => ({
      ...cam,
      isActive: aliveSet.has(cam.id),
    }));
    return res.json({ success: true, data });
  } catch {
    // AI server unreachable — return DB values as-is (graceful degradation)
    return res.json({ success: true, data: cameras });
  }
});

export const getOne = asyncHandler(async (req: Request, res: Response) => {
  const data = await camerasService.getCamera(param(req.params.id));
  res.json({ success: true, data });
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  const result = createCameraSchema.safeParse(req.body);
  if (!result.success) throw new AppError('Validation failed', 422, 'VALIDATION_ERROR');
  const data = await camerasService.createCamera(result.data);
  res.status(201).json({ success: true, data });
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  const result = updateCameraSchema.safeParse(req.body);
  if (!result.success) throw new AppError('Validation failed', 422, 'VALIDATION_ERROR');
  const data = await camerasService.updateCamera(param(req.params.id), result.data);
  res.json({ success: true, data });
});

export const remove = asyncHandler(async (req: Request, res: Response) => {
  const id = param(req.params.id);
  try {
    await aiClient.stopCamera(id);
  } catch {
    /* AI server may be down or camera not running */
  }
  await camerasService.deleteCamera(id);
  res.json({ success: true });
});

export const start = asyncHandler(async (req: Request, res: Response) => {
  const cam = await camerasService.getCamera(param(req.params.id));
  await aiClient.startCamera(cam.id, cam.rtspUrl, cam.name);
  await camerasService.updateCamera(cam.id, { isActive: true });
  res.json({ success: true });
});

export const setDebugPreview = asyncHandler(async (req: Request, res: Response) => {
  const id = param(req.params.id);
  const enabled = Boolean((req.body as { enabled?: boolean }).enabled);
  await aiClient.setDebugPreview(id, enabled);
  res.json({ success: true, data: { cameraId: id, enabled } });
});

export const stop = asyncHandler(async (req: Request, res: Response) => {
  const id = param(req.params.id);
  // Best-effort: even if AI server is down, mark camera inactive in DB
  try {
    await aiClient.stopCamera(id);
  } catch {
    /* AI server may already be stopped or unreachable — still update DB */
  }
  await camerasService.updateCamera(id, { isActive: false });
  res.json({ success: true });
});

export const status = asyncHandler(async (_req: Request, res: Response) => {
  const data = await aiClient.getCamerasStatus();
  res.json({ success: true, data });
});

/** SSE stream — camera FPS stats pushed from Redis (no polling). */
export const statsStream = asyncHandler(async (req: Request, res: Response) => {
  req.socket.setTimeout(0);
  const initial = await loadInitialCameraStats();
  addCameraStatsSseClient(res, initial);
});

/**
 * @openapi
 * /cameras/topology:
 *   get:
 *     tags: [Cameras]
 *     summary: Get camera adjacency topology
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200:
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/SuccessEnvelope' }
 */
export const getTopology = asyncHandler(async (_req: Request, res: Response) => {
  const row = await db.appSetting.findUnique({ where: { key: TOPOLOGY_KEY } });
  let data: unknown = {};
  if (row?.value) {
    try {
      data = JSON.parse(row.value);
    } catch {
      data = {};
    }
  }
  res.json({ success: true, data });
});

/**
 * @openapi
 * /cameras/topology:
 *   put:
 *     tags: [Cameras]
 *     summary: Replace camera adjacency topology (admin/manager)
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       content:
 *         application/json:
 *           schema: { type: object }
 *     responses:
 *       200:
 *         content:
 *           application/json:
 *             schema: { $ref: '#/components/schemas/SuccessEnvelope' }
 */
export const upsertTopology = asyncHandler(async (req: Request, res: Response) => {
  const result = topologySchema.safeParse(req.body);
  if (!result.success) {
    throw new AppError('Invalid topology format', 422, 'VALIDATION_ERROR');
  }
  const value = JSON.stringify(result.data);
  await db.appSetting.upsert({
    where: { key: TOPOLOGY_KEY },
    create: { key: TOPOLOGY_KEY, value },
    update: { value },
  });
  res.json({ success: true, data: result.data });
});
