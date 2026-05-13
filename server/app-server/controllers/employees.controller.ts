import type { Request, Response } from 'express';

import * as aiClient from '../services/ai-client.js';
import * as employeesService from '../services/employees.service.js';
import { AppError, asyncHandler } from '../utils/app-error.js';
import { param } from '../utils/params.js';
import { createEmployeeSchema, updateEmployeeSchema } from '../validators/employee.validator.js';

export const list = asyncHandler(async (req: Request, res: Response) => {
  const isActive = req.query.isActive === 'true' ? true : req.query.isActive === 'false' ? false : undefined;
  const data = await employeesService.listEmployees(isActive);
  res.json({ success: true, data });
});

export const getOne = asyncHandler(async (req: Request, res: Response) => {
  const data = await employeesService.getEmployee(param(req.params.id));
  res.json({ success: true, data });
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  const result = createEmployeeSchema.safeParse(req.body);
  if (!result.success) throw new AppError('Validation failed', 422, 'VALIDATION_ERROR');
  const data = await employeesService.createEmployee(result.data);
  res.status(201).json({ success: true, data });
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  const result = updateEmployeeSchema.safeParse(req.body);
  if (!result.success) throw new AppError('Validation failed', 422, 'VALIDATION_ERROR');
  const data = await employeesService.updateEmployee(param(req.params.id), result.data);
  res.json({ success: true, data });
});

export const remove = asyncHandler(async (req: Request, res: Response) => {
  await employeesService.deleteEmployee(param(req.params.id));
  res.json({ success: true });
});

export const enroll = asyncHandler(async (req: Request, res: Response) => {
  const files = req.files as Express.Multer.File[];
  if (!files || files.length === 0) throw new AppError('No files uploaded', 400, 'NO_FILES');
  const id = param(req.params.id);
  await employeesService.setEnrollmentStatus(id, 'pending');
  try {
    const aiResult = await aiClient.enrollEmployee(id, files.map((f) => ({ buffer: f.buffer, originalname: f.originalname, mimetype: f.mimetype })));
    await employeesService.setEnrollmentStatus(id, 'enrolled');
    res.json({ success: true, data: aiResult });
  } catch (err) {
    await employeesService.setEnrollmentStatus(id, 'failed');
    throw err;
  }
});

export const removeEnrollment = asyncHandler(async (req: Request, res: Response) => {
  const id = param(req.params.id);
  await aiClient.removeEnrollment(id);
  await employeesService.setEnrollmentStatus(id, 'pending');
  res.json({ success: true });
});
