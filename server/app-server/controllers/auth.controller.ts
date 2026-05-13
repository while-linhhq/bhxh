import type { Request, Response, NextFunction } from 'express';

import * as authService from '../services/auth.service.js';
import { loginSchema, refreshSchema } from '../validators/auth.validator.js';
import { asyncHandler, AppError } from '../utils/app-error.js';

export const login = asyncHandler(async (req: Request, res: Response) => {
  const result = loginSchema.safeParse(req.body);
  if (!result.success) {
    throw new AppError('Validation failed', 422, 'VALIDATION_ERROR');
  }
  const data = await authService.login(result.data.username, result.data.password);
  res.json({ success: true, data });
});

export const refresh = asyncHandler(async (req: Request, res: Response) => {
  const result = refreshSchema.safeParse(req.body);
  if (!result.success) throw new AppError('Validation failed', 422, 'VALIDATION_ERROR');
  const data = await authService.refreshAccessToken(result.data.refreshToken);
  res.json({ success: true, data });
});
