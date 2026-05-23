import type { Request, Response } from 'express';

import { asyncHandler, AppError } from '../utils/app-error.js';
import { param } from '../utils/params.js';
import { db } from '../services/db.js';
import { env } from '../config/env.js';
import { getEnrollmentThumbnailUrl } from '../services/enrollment-thumbnail.js';
import { buildStorageProxyPath } from '../utils/storage-proxy-url.js';
import { cameraNameByIds } from '../services/camera-labels.js';

export const list = asyncHandler(async (req: Request, res: Response) => {
  const { date, employeeId, status } = req.query as Record<string, string>;

  const data = await db.attendanceRecord.findMany({
    where: {
      ...(date && { workDate: new Date(date) }),
      ...(employeeId && { employeeId }),
      ...(status && { status }),
    },
    include: { employee: { select: { fullName: true, department: true } } },
    orderBy: [{ workDate: 'desc' }, { firstSeenAt: 'asc' }],
  });

  res.json({ success: true, data });
});

export const today = asyncHandler(async (_req: Request, res: Response) => {
  const todayDate = new Date();
  todayDate.setHours(0, 0, 0, 0);

  const data = await db.attendanceRecord.findMany({
    where: { workDate: todayDate },
    include: { employee: { select: { fullName: true, department: true } } },
    orderBy: { firstSeenAt: 'asc' },
  });

  res.json({ success: true, data, date: todayDate.toISOString().split('T')[0] });
});

export const detail = asyncHandler(async (req: Request, res: Response) => {
  const id = param(req.params.id);

  const record = await db.attendanceRecord.findUnique({
    where: { id },
    include: {
      employee: {
        select: { id: true, fullName: true, department: true, position: true, enrollmentStatus: true },
      },
    },
  });

  if (!record) {
    throw new AppError('Attendance record not found', 404, 'NOT_FOUND');
  }

  const workDate = record.workDate;
  const dayStart = new Date(workDate);
  dayStart.setHours(0, 0, 0, 0);
  const dayEnd = new Date(dayStart);
  dayEnd.setDate(dayEnd.getDate() + 1);

  const visits = await db.subjectVisit.findMany({
    where: {
      identityType: 'employee',
      identityId: record.employeeId,
      enteredAt: { gte: dayStart, lt: dayEnd },
    },
    orderBy: { enteredAt: 'asc' },
  });

  const visitWithSnapshot = visits.find((v) => v.snapshotPath);
  const detectedSnapshotUrl = visitWithSnapshot?.snapshotPath
    ? buildStorageProxyPath(env.minio.bucketSnapshots, visitWithSnapshot.snapshotPath)
    : null;

  const enrollmentThumbnailUrl = await getEnrollmentThumbnailUrl(record.employeeId);

  const cameraIds = [
    record.firstCamera,
    record.lastCamera,
    visitWithSnapshot?.cameraId,
  ].filter((c): c is string => !!c);
  const cameraNames = await cameraNameByIds(cameraIds);

  res.json({
    success: true,
    data: {
      record,
      enrollmentThumbnailUrl,
      detectedSnapshotUrl,
      matchConfidence: null,
      detectedAt: visitWithSnapshot?.enteredAt ?? record.firstSeenAt,
      detectedCameraId: visitWithSnapshot?.cameraId ?? record.firstCamera,
      detectedCameraName: visitWithSnapshot?.cameraId
        ? cameraNames.get(visitWithSnapshot.cameraId) ?? visitWithSnapshot.cameraId
        : record.firstCamera
          ? cameraNames.get(record.firstCamera) ?? record.firstCamera
          : null,
      visitCount: visits.length,
    },
  });
});
