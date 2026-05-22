import type { Request, Response } from 'express';

import { asyncHandler } from '../utils/app-error.js';
import { cameraNameByIds } from '../services/camera-labels.js';
import { db } from '../services/db.js';

export const journey = asyncHandler(async (req: Request, res: Response) => {
  const { identityId } = req.params;
  const date = req.query.date as string;

  const where: Record<string, unknown> = { identityId };
  if (date) {
    const start = new Date(date);
    const end = new Date(date);
    end.setDate(end.getDate() + 1);
    where.enteredAt = { gte: start, lt: end };
  }

  const visits = await db.subjectVisit.findMany({
    where,
    orderBy: { enteredAt: 'asc' },
  });

  res.json({ success: true, data: { identityId, date, journey: visits } });
});

export const liveView = asyncHandler(async (_req: Request, res: Response) => {
  const active = await db.subjectVisit.findMany({
    where: { exitedAt: null },
    orderBy: [{ cameraId: 'asc' }, { enteredAt: 'asc' }],
  });

  // Enrich with employee info
  const employeeIds = active.filter((v) => v.identityType === 'employee').map((v) => v.identityId!);
  const employees = await db.employee.findMany({
    where: { id: { in: employeeIds } },
    select: { id: true, fullName: true, department: true },
  });
  const empMap = new Map(employees.map((e) => [e.id, e]));

  const data = active.map((v) => ({
    ...v,
    employee: v.identityId ? empMap.get(v.identityId) : null,
  }));

  res.json({ success: true, data });
});

export const strangers = asyncHandler(async (req: Request, res: Response) => {
  const date = req.query.date as string | undefined;
  const rawInc = req.query.include_unknown;
  const includeUnknown = rawInc !== '0' && rawInc !== 'false';

  const where: Record<string, unknown> = {
    identityType: includeUnknown ? { in: ['stranger', 'unknown'] } : 'stranger',
  };

  if (date) {
    const start = new Date(date);
    const end = new Date(date);
    end.setDate(end.getDate() + 1);
    where.enteredAt = { gte: start, lt: end };
  }

  const data = await db.subjectVisit.findMany({ where, orderBy: { enteredAt: 'desc' } });
  res.json({ success: true, data });
});

export const longStayAlerts = asyncHandler(async (req: Request, res: Response) => {
  const thresholdMinutes = Number(req.query.threshold_minutes ?? 10);
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);

  const data = await db.subjectVisit.findMany({
    where: {
      identityType: 'stranger',
      enteredAt: { gte: since },
      exitedAt: { not: null },
    },
    orderBy: { enteredAt: 'desc' },
  });

  // Filter by duration (computed field not in Prisma schema — calculate in JS)
  const thresholdSeconds = thresholdMinutes * 60;
  const alerts = data.filter((v) => {
    if (!v.exitedAt) return false;
    const duration = (v.exitedAt.getTime() - v.enteredAt.getTime()) / 1000;
    return duration > thresholdSeconds;
  });

  const cameraNames = await cameraNameByIds(alerts.map((v) => v.cameraId));
  const enriched = alerts.map((v) => ({
    ...v,
    cameraName: v.cameraId ? cameraNames.get(v.cameraId) ?? null : null,
  }));

  res.json({ success: true, data: enriched });
});
