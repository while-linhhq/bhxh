import type { Request, Response } from 'express';

import ExcelJS from 'exceljs';
import { asyncHandler, AppError } from '../utils/app-error.js';
import { db } from '../services/db.js';

export const attendanceReport = asyncHandler(async (req: Request, res: Response) => {
  const { from, to } = req.query as Record<string, string>;
  if (!from || !to) throw new AppError('from and to query params required', 400, 'VALIDATION_ERROR');

  const records = await db.attendanceRecord.findMany({
    where: {
      workDate: {
        gte: new Date(from),
        lte: new Date(to),
      },
    },
    include: { employee: { select: { fullName: true, department: true, position: true } } },
    orderBy: [{ workDate: 'asc' }, { employee: { fullName: 'asc' } }],
  });

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Báo cáo chấm công');

  // Header row
  sheet.columns = [
    { header: 'Mã NV', key: 'employeeId', width: 12 },
    { header: 'Họ tên', key: 'fullName', width: 28 },
    { header: 'Phòng ban', key: 'department', width: 20 },
    { header: 'Chức vụ', key: 'position', width: 20 },
    { header: 'Ngày làm việc', key: 'workDate', width: 16 },
    { header: 'Giờ vào', key: 'firstSeenAt', width: 18 },
    { header: 'Giờ ra', key: 'lastSeenAt', width: 18 },
    { header: 'Tổng giờ (phút)', key: 'totalMinutes', width: 16 },
    { header: 'Trạng thái', key: 'status', width: 14 },
  ];

  // Style header
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1B3A5C' } };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center' };

  for (const rec of records) {
    sheet.addRow({
      employeeId: rec.employeeId,
      fullName: rec.employee.fullName,
      department: rec.employee.department ?? '',
      position: rec.employee.position ?? '',
      workDate: rec.workDate.toISOString().split('T')[0],
      firstSeenAt: rec.firstSeenAt ? rec.firstSeenAt.toLocaleTimeString('vi-VN') : '',
      lastSeenAt: rec.lastSeenAt ? rec.lastSeenAt.toLocaleTimeString('vi-VN') : '',
      totalMinutes: rec.totalDurationSeconds ? Math.round(rec.totalDurationSeconds / 60) : '',
      status: rec.status === 'present' ? 'Có mặt' : rec.status === 'late' ? 'Muộn' : 'Vắng',
    });
  }

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="chamcong_${from}_${to}.xlsx"`);
  await workbook.xlsx.write(res);
});
