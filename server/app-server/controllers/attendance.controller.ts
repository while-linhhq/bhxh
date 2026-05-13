import type { Request, Response } from 'express';

import { asyncHandler } from '../utils/app-error.js';
import { db } from '../services/db.js';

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
