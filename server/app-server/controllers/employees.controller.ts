import type { Request, Response } from 'express';
import axios from 'axios';

import * as aiClient from '../services/ai-client.js';
import * as employeesService from '../services/employees.service.js';
import {
  mapEnrollmentThumbnails,
  streamEnrollmentPhoto,
} from '../services/enrollment-thumbnail.js';
import { getSettingsSnapshot } from '../services/settings-cache.js';
import { AppError, asyncHandler } from '../utils/app-error.js';
import { param } from '../utils/params.js';
import { createEmployeeSchema, updateEmployeeSchema } from '../validators/employee.validator.js';

export const list = asyncHandler(async (req: Request, res: Response) => {
  const isActive = req.query.isActive === 'true' ? true : req.query.isActive === 'false' ? false : undefined;
  const rows = await employeesService.listEmployees(isActive);
  const data = await mapEnrollmentThumbnails(rows);
  res.json({ success: true, data });
});

export const getOne = asyncHandler(async (req: Request, res: Response) => {
  const emp = await employeesService.getEmployee(param(req.params.id));
  const [data] = await mapEnrollmentThumbnails([emp]);
  res.json({ success: true, data });
});

export const enrollmentPhoto = asyncHandler(async (req: Request, res: Response) => {
  await streamEnrollmentPhoto(param(req.params.id), res);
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
  const minImages = getSettingsSnapshot().enrollmentMinImages;
  if (files.length < minImages) {
    throw new AppError(`Cần ít nhất ${minImages} ảnh`, 400, 'NOT_ENOUGH_IMAGES');
  }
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

export const verifyEnrollment = asyncHandler(async (req: Request, res: Response) => {
  const files = req.files as Express.Multer.File[];
  if (!files?.length) throw new AppError('No files uploaded', 400, 'NO_FILES');
  const id = param(req.params.id);
  const emp = await employeesService.getEmployee(id);
  if (emp.enrollmentStatus !== 'enrolled') {
    throw new AppError('Nhân viên chưa ở trạng thái đã đăng ký khuôn mặt.', 400, 'NOT_ENROLLED');
  }
  let verification: aiClient.VerifyEnrollmentAiPayload;
  try {
    verification = await aiClient.verifyEnrollmentRemote(
      id,
      files.map((f) => ({ buffer: f.buffer, originalname: f.originalname, mimetype: f.mimetype })),
    );
  } catch (err) {
    let msg = 'Gọi AI kiểm tra đăng ký thất bại';
    if (axios.isAxiosError(err) && err.response?.data && typeof err.response.data === 'object') {
      const body = err.response.data as { detail?: unknown; message?: string };
      if (typeof body.detail === 'string') {
        msg = body.detail;
      } else if (body.detail !== undefined) {
        msg = JSON.stringify(body.detail);
      } else if (typeof body.message === 'string') {
        msg = body.message;
      }
    }
    const status = axios.isAxiosError(err) && err.response?.status ? err.response.status : 502;
    throw new AppError(msg, status, 'AI_VERIFY_FAILED');
  }
  res.json({ success: true, data: { employee: emp, verification } });
});
