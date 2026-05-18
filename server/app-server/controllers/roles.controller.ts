import type { Request, Response } from 'express';
import { AppError, asyncHandler } from '../utils/app-error.js';
import * as rolesService from '../services/roles.service.js';
import { param } from '../utils/params.js';
import { createRoleSchema, updateRoleSchema } from '../validators/role.validator.js';

export const list = asyncHandler(async (_req: Request, res: Response) => {
  const data = await rolesService.listRoles();
  res.json({ success: true, data });
});

export const getOne = asyncHandler(async (req: Request, res: Response) => {
  const data = await rolesService.getRole(param(req.params.id));
  res.json({ success: true, data });
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  const result = createRoleSchema.safeParse(req.body);
  if (!result.success) {
    throw new AppError('Validation failed', 422, 'VALIDATION_ERROR');
  }
  const data = await rolesService.createRole(result.data);
  res.status(201).json({ success: true, data });
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  const result = updateRoleSchema.safeParse(req.body);
  if (!result.success) {
    throw new AppError('Validation failed', 422, 'VALIDATION_ERROR');
  }
  const data = await rolesService.updateRole(param(req.params.id), result.data);
  res.json({ success: true, data });
});

export const remove = asyncHandler(async (req: Request, res: Response) => {
  await rolesService.deleteRole(param(req.params.id));
  res.status(204).send();
});
