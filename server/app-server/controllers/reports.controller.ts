import type { Request, Response } from 'express';

import { asyncHandler, AppError } from '../utils/app-error.js';
import { exportReport } from '../services/reports/report-export.js';
import {
  isReportFormat,
  isReportType,
  REPORT_META,
} from '../services/reports/report-types.js';

function parseRange(req: Request): { from: string; to: string } {
  const { from, to } = req.query as Record<string, string>;
  if (!from || !to) {
    throw new AppError('from and to query params required', 400, 'VALIDATION_ERROR');
  }
  return { from, to };
}

export const exportReportHandler = asyncHandler(async (req: Request, res: Response) => {
  const typeRaw = String(req.query.type ?? req.params.type ?? '');
  const formatRaw = String(req.query.format ?? 'xlsx');

  if (!isReportType(typeRaw)) {
    throw new AppError('Invalid report type', 400, 'VALIDATION_ERROR');
  }
  if (!isReportFormat(formatRaw)) {
    throw new AppError('format must be xlsx or pdf', 400, 'VALIDATION_ERROR');
  }

  const { from, to } = parseRange(req);
  await exportReport(res, typeRaw, from, to, formatRaw);
});

/** @deprecated Use GET /api/reports/export?type=attendance */
export const attendanceReport = asyncHandler(async (req: Request, res: Response) => {
  const { from, to } = parseRange(req);
  await exportReport(res, 'attendance', from, to, 'xlsx');
});

export const listReportTypes = asyncHandler(async (_req: Request, res: Response) => {
  const types = Object.values(REPORT_META).map((m) => ({
    type: m.type,
    title: m.title,
  }));
  res.json({ success: true, data: types });
});
