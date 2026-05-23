import { env } from '../../config/env.js';
import { db } from '../db.js';
import { cameraNameByIds } from '../camera-labels.js';
import { getEnrollmentThumbnailObject } from '../enrollment-thumbnail.js';
import type { ReportType } from './report-types.js';

export type ReportRow = Record<string, string | number> & {
  _imagePath?: string;
  _imageBucket?: string;
};

function parseDateRange(from: string, to: string) {
  const start = new Date(from);
  start.setHours(0, 0, 0, 0);
  const end = new Date(to);
  end.setHours(23, 59, 59, 999);
  return { start, end };
}

function formatTime(d: Date | null | undefined): string {
  if (!d) return '';
  return d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function formatDateTime(d: Date | null | undefined): string {
  if (!d) return '';
  return d.toLocaleString('vi-VN');
}

function identityTypeLabel(type: string): string {
  if (type === 'employee') return 'Thành viên';
  if (type === 'stranger') return 'Người lạ';
  if (type === 'unknown') return 'Chưa xác nhận';
  return type;
}

function attendanceStatusLabel(status: string): string {
  if (status === 'absent') return 'Vắng';
  if (status === 'late') return 'Đi muộn';
  return 'Có mặt';
}

function snapshotImageFields(
  path: string | null | undefined,
  bucket = env.minio.bucketSnapshots,
): Pick<ReportRow, '_imagePath' | '_imageBucket'> {
  if (!path) return {};
  return { _imagePath: path, _imageBucket: bucket };
}

function strangerSnapshotPath(
  snapshotPath: string | null,
  bodySnapshotPath: string | null,
): string | null {
  return snapshotPath ?? bodySnapshotPath;
}

export async function fetchReportRows(
  type: ReportType,
  from: string,
  to: string,
): Promise<ReportRow[]> {
  const { start, end } = parseDateRange(from, to);

  switch (type) {
    case 'attendance': {
      const records = await db.attendanceRecord.findMany({
        where: { workDate: { gte: start, lte: end } },
        include: {
          employee: { select: { fullName: true, department: true, position: true } },
        },
        orderBy: [{ workDate: 'asc' }, { employee: { fullName: 'asc' } }],
      });
      const cameraNames = await cameraNameByIds(records.map((r) => r.firstCamera));

      const employeeIds = [...new Set(records.map((r) => r.employeeId))];
      const visits = await db.subjectVisit.findMany({
        where: {
          identityType: 'employee',
          identityId: { in: employeeIds },
          enteredAt: { gte: start, lte: end },
          snapshotPath: { not: null },
        },
        select: { identityId: true, snapshotPath: true, enteredAt: true },
        orderBy: { enteredAt: 'asc' },
      });

      const detectedByEmpDate = new Map<string, string>();
      for (const v of visits) {
        if (!v.identityId || !v.snapshotPath) continue;
        const dateStr = v.enteredAt.toISOString().split('T')[0];
        const key = `${v.identityId}|${dateStr}`;
        if (!detectedByEmpDate.has(key)) {
          detectedByEmpDate.set(key, v.snapshotPath);
        }
      }

      const enrollmentByEmp = new Map<string, { bucket: string; path: string }>();
      await Promise.all(
        employeeIds.map(async (empId) => {
          const obj = await getEnrollmentThumbnailObject(empId);
          if (obj) enrollmentByEmp.set(empId, obj);
        }),
      );

      return records.map((rec, i) => {
        const workDateStr = rec.workDate.toISOString().split('T')[0];
        const detectedPath = detectedByEmpDate.get(`${rec.employeeId}|${workDateStr}`);
        const enrollment = enrollmentByEmp.get(rec.employeeId);
        const image = detectedPath
          ? snapshotImageFields(detectedPath)
          : enrollment
            ? snapshotImageFields(enrollment.path, enrollment.bucket)
            : {};

        return {
          rowNum: i + 1,
          ...image,
          employeeId: rec.employeeId,
          fullName: rec.employee.fullName,
          department: rec.employee.department ?? '',
          position: rec.employee.position ?? '',
          workDate: workDateStr,
          firstSeenAt: formatTime(rec.firstSeenAt),
          lastSeenAt: formatTime(rec.lastSeenAt),
          totalMinutes: rec.totalDurationSeconds ? Math.round(rec.totalDurationSeconds / 60) : '',
          firstCamera: rec.firstCamera ? cameraNames.get(rec.firstCamera) ?? rec.firstCamera : '',
          status: attendanceStatusLabel(rec.status),
        };
      });
    }

    case 'presence':
    case 'journey': {
      const visits = await db.subjectVisit.findMany({
        where: {
          enteredAt: { gte: start, lte: end },
          ...(type === 'journey'
            ? { identityType: { in: ['employee', 'stranger'] } }
            : {}),
        },
        orderBy:
          type === 'journey'
            ? [{ identityId: 'asc' }, { enteredAt: 'asc' }]
            : [{ enteredAt: 'desc' }],
      });

      const employeeIds = visits
        .filter((v) => v.identityType === 'employee' && v.identityId)
        .map((v) => v.identityId!);
      const employees = await db.employee.findMany({
        where: { id: { in: employeeIds } },
        select: { id: true, fullName: true },
      });
      const empMap = new Map(employees.map((e) => [e.id, e.fullName]));
      const cameraNames = await cameraNameByIds(visits.map((v) => v.cameraId));

      return visits.map((v, i) => ({
        rowNum: i + 1,
        ...snapshotImageFields(v.snapshotPath),
        identityType: identityTypeLabel(v.identityType),
        identityId: v.identityId ?? v.globalTrackId,
        fullName:
          v.identityType === 'employee' && v.identityId
            ? empMap.get(v.identityId) ?? ''
            : '',
        cameraName: v.cameraId ? cameraNames.get(v.cameraId) ?? v.cameraId : '',
        enteredAt: formatDateTime(v.enteredAt),
        exitedAt: v.exitedAt ? formatDateTime(v.exitedAt) : 'Đang ở',
        cameFromCamera: v.cameFromCamera ?? '',
        nextCamera: type === 'journey' ? (v.nextCamera ?? '') : '',
      }));
    }

    case 'strangers': {
      const rows = await db.stranger.findMany({
        where: { firstSeenAt: { gte: start, lte: end } },
        orderBy: { firstSeenAt: 'desc' },
      });
      const cameraNames = await cameraNameByIds(rows.map((s) => s.firstCamera));
      return rows.map((s, i) => ({
        rowNum: i + 1,
        ...snapshotImageFields(strangerSnapshotPath(s.snapshotPath, s.bodySnapshotPath)),
        id: s.id,
        firstSeenAt: formatDateTime(s.firstSeenAt),
        cameraName: s.firstCamera ? cameraNames.get(s.firstCamera) ?? s.firstCamera : '',
        resolved: s.isResolved ? 'Đã xác nhận' : 'Chưa xác nhận',
        note: s.note ?? '',
      }));
    }

    case 'unconfirmed': {
      const visits = await db.subjectVisit.findMany({
        where: {
          identityType: 'unknown',
          enteredAt: { gte: start, lte: end },
        },
        orderBy: { enteredAt: 'desc' },
      });
      const cameraNames = await cameraNameByIds(visits.map((v) => v.cameraId));
      return visits.map((v, i) => ({
        rowNum: i + 1,
        ...snapshotImageFields(v.snapshotPath),
        globalTrackId: v.globalTrackId,
        cameraName: v.cameraId ? cameraNames.get(v.cameraId) ?? v.cameraId : '',
        enteredAt: formatDateTime(v.enteredAt),
        exitedAt: v.exitedAt ? formatDateTime(v.exitedAt) : 'Đang ở',
      }));
    }

    default:
      return [];
  }
}
