import type { Request, Response } from 'express';

import { getSettingsSnapshot } from '../services/settings-cache.js';
import * as settingsService from '../services/settings.service.js';
import { AppError, asyncHandler } from '../utils/app-error.js';
import { parseSettingsPatch } from '../validators/settings.validator.js';

export const getPublic = asyncHandler(async (_req: Request, res: Response) => {
  const s = getSettingsSnapshot();
  res.json({
    success: true,
    data: {
      appTitle: s.appTitle,
      enrollmentMinImages: s.enrollmentMinImages,
      enrollmentMinEmbeddings: s.enrollmentMinEmbeddings,
    },
  });
});

export const list = asyncHandler(async (_req: Request, res: Response) => {
  const data = await settingsService.listSettingsForAdmin();
  res.json({ success: true, data });
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  const patch = parseSettingsPatch(req.body);
  if (Object.keys(patch).length === 0) {
    throw new AppError('No fields to update', 422, 'VALIDATION_ERROR');
  }
  await settingsService.upsertSettings(patch);
  const data = await settingsService.listSettingsForAdmin();
  res.json({ success: true, data });
});
