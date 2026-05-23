import type { Request, Response } from 'express';

import { asyncHandler, AppError } from '../utils/app-error.js';
import { param } from '../utils/params.js';
import { cameraNameByIds } from '../services/camera-labels.js';
import { db } from '../services/db.js';
import { env } from '../config/env.js';
import { buildStorageProxyPath } from '../utils/storage-proxy-url.js';
import { enrichJourneyVisits } from '../services/trace/journey-enrichment.js';
import { enrichLivePresence } from '../services/trace/live-presence-enrichment.js';

export const journey = asyncHandler(async (req: Request, res: Response) => {
  const identityId = param(req.params.identityId);
  const date = req.query.date as string | undefined;
  const rawType = req.query.identityType as string | undefined;

  const where: Record<string, unknown> = { identityId };
  if (rawType === 'employee' || rawType === 'stranger') {
    where.identityType = rawType;
  }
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

  const { visits: enriched, summary } = await enrichJourneyVisits(visits);

  let subjectLabel: string | null = null;
  if (visits[0]?.identityType === 'employee' && identityId) {
    const emp = await db.employee.findUnique({
      where: { id: identityId },
      select: { fullName: true, department: true },
    });
    if (emp) {
      subjectLabel = emp.department ? `${emp.fullName} (${emp.department})` : emp.fullName;
    }
  }

  const journey = enriched.map((row) => ({
    ...row,
    enteredAt: row.enteredAt.toISOString(),
    exitedAt: row.exitedAt?.toISOString() ?? null,
    snapshotUrl: row.snapshotPath
      ? buildStorageProxyPath(env.minio.bucketSnapshots, row.snapshotPath)
      : null,
  }));

  res.json({
    success: true,
    data: {
      identityId,
      date: date ?? null,
      identityType: visits[0]?.identityType ?? rawType ?? null,
      subjectLabel,
      summary,
      journey,
    },
  });
});

export const liveView = asyncHandler(async (req: Request, res: Response) => {
  const rawType = req.query.identityType as string | undefined;
  const cameraId = (req.query.cameraId as string | undefined)?.trim();

  const where: Record<string, unknown> = { exitedAt: null };
  if (rawType === 'employee' || rawType === 'stranger' || rawType === 'unknown') {
    where.identityType = rawType;
  } else if (rawType === 'strangers') {
    where.identityType = { in: ['stranger', 'unknown'] };
  }
  if (cameraId) {
    where.cameraId = cameraId;
  }

  const active = await db.subjectVisit.findMany({
    where,
    orderBy: [{ cameraId: 'asc' }, { enteredAt: 'asc' }],
  });

  const { items, summary } = await enrichLivePresence(active);

  const rows = items.map((row) => ({
    ...row,
    enteredAt: row.enteredAt.toISOString(),
    strangerFirstSeenAt: row.strangerFirstSeenAt?.toISOString() ?? null,
    snapshotUrl: row.snapshotPath
      ? buildStorageProxyPath(env.minio.bucketSnapshots, row.snapshotPath)
      : null,
    employee:
      row.presenceKind === 'member' && row.identityId
        ? {
            fullName: row.displayName,
            department: row.department,
          }
        : null,
  }));

  res.json({ success: true, data: { summary, items: rows } });
});

export const strangers = asyncHandler(async (req: Request, res: Response) => {
  const date = req.query.date as string | undefined;
  const rawInc = req.query.include_unknown;
  const includeUnknown = rawInc !== '0' && rawInc !== 'false';
  const identityType = req.query.identityType as string | undefined;
  const cameraId = (req.query.cameraId as string | undefined)?.trim();

  const where: Record<string, unknown> = {};

  if (identityType === 'unknown' || identityType === 'stranger' || identityType === 'employee') {
    where.identityType = identityType;
  } else {
    where.identityType = includeUnknown ? { in: ['stranger', 'unknown'] } : 'stranger';
  }

  if (date) {
    const start = new Date(date);
    const end = new Date(date);
    end.setDate(end.getDate() + 1);
    where.enteredAt = { gte: start, lt: end };
  }

  if (cameraId) {
    where.cameraId = cameraId;
  }

  const rows = await db.subjectVisit.findMany({ where, orderBy: { enteredAt: 'desc' } });
  const cameraNames = await cameraNameByIds(rows.map((v) => v.cameraId));

  const data = rows.map((v) => ({
    ...v,
    cameraName: v.cameraId ? cameraNames.get(v.cameraId) ?? null : null,
    snapshotUrl: v.snapshotPath
      ? buildStorageProxyPath(env.minio.bucketSnapshots, v.snapshotPath)
      : null,
  }));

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

export const deleteVisit = asyncHandler(async (req: Request, res: Response) => {
  const id = param(req.params.id);
  const visit = await db.subjectVisit.findUnique({ where: { id } });
  if (!visit) {
    throw new AppError('Visit not found', 404, 'NOT_FOUND');
  }
  await db.subjectVisit.delete({ where: { id } });
  res.json({ success: true, data: { id } });
});
