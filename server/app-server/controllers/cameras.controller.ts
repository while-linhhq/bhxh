import type { Request, Response } from 'express';

import * as aiClient from '../services/ai-client.js';
import * as camerasService from '../services/cameras.service.js';
import { AppError, asyncHandler } from '../utils/app-error.js';
import { param } from '../utils/params.js';
import { createCameraSchema, updateCameraSchema } from '../validators/camera.validator.js';

export const list = asyncHandler(async (_req: Request, res: Response) => {
  const data = await camerasService.listCameras();
  res.json({ success: true, data });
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
  await camerasService.deleteCamera(param(req.params.id));
  res.json({ success: true });
});

export const start = asyncHandler(async (req: Request, res: Response) => {
  const cam = await camerasService.getCamera(param(req.params.id));
  await aiClient.startCamera(cam.id, cam.rtspUrl, cam.name);
  await camerasService.updateCamera(cam.id, { isActive: true });
  res.json({ success: true });
});

export const stop = asyncHandler(async (req: Request, res: Response) => {
  await aiClient.stopCamera(param(req.params.id));
  res.json({ success: true });
});

export const status = asyncHandler(async (_req: Request, res: Response) => {
  const data = await aiClient.getCamerasStatus();
  res.json({ success: true, data });
});
