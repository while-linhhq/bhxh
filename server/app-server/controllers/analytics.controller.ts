import type { Request, Response } from 'express';
import { asyncHandler } from '../utils/app-error.js';
import { db } from '../services/db.js';

// ─── Day ──────────────────────────────────────────────────────────────────────

async function dayAnalytics(dateStr: string) {
  const start = new Date(`${dateStr}T00:00:00.000Z`);
  const end = new Date(`${dateStr}T23:59:59.999Z`);

  const [hourlyRows, presentCount, rolePresentRows, roleTotalRows, avgRow, strangerRow] =
    await Promise.all([
      db.$queryRaw<Array<{ hour: number; count: bigint }>>`
        SELECT EXTRACT(HOUR FROM first_seen_at)::int AS hour,
               COUNT(*)::bigint AS count
        FROM attendance_records
        WHERE work_date = ${dateStr}::date
          AND first_seen_at IS NOT NULL
          AND status <> 'absent'
        GROUP BY hour ORDER BY hour
      `,
      db.attendanceRecord.count({ where: { workDate: start, status: { not: 'absent' } } }),
      db.$queryRaw<Array<{ role_name: string | null; count: bigint }>>`
        SELECT COALESCE(r.name, '') AS role_name, COUNT(DISTINCT a.employee_id)::bigint AS count
        FROM attendance_records a
        JOIN employees e ON a.employee_id = e.id
        LEFT JOIN roles r ON e.role_id = r.id
        WHERE a.work_date = ${dateStr}::date AND a.status <> 'absent'
        GROUP BY COALESCE(r.name, '')
      `,
      db.$queryRaw<Array<{ role_name: string | null; count: bigint }>>`
        SELECT COALESCE(r.name, '') AS role_name, COUNT(*)::bigint AS count
        FROM employees e
        LEFT JOIN roles r ON e.role_id = r.id
        WHERE e.is_active = true
        GROUP BY COALESCE(r.name, '')
      `,
      db.$queryRaw<Array<{ avg: string | null }>>`
        SELECT AVG(total_duration_seconds)::text AS avg
        FROM attendance_records
        WHERE work_date = ${dateStr}::date AND total_duration_seconds IS NOT NULL
      `,
      db.$queryRaw<Array<{ count: bigint }>>`
        SELECT COUNT(*)::bigint AS count FROM strangers
        WHERE first_seen_at >= ${start} AND first_seen_at <= ${end}
      `,
    ]);

  const totalEmployees = await db.employee.count({ where: { isActive: true } });

  const roleMap = new Map<string, { present: number; total: number }>();
  for (const r of roleTotalRows) {
    const role = r.role_name?.trim() ?? '';
    roleMap.set(role, { present: 0, total: Number(r.count) });
  }
  for (const r of rolePresentRows) {
    const role = r.role_name?.trim() ?? '';
    const entry = roleMap.get(role) ?? { present: 0, total: 0 };
    entry.present = Number(r.count);
    roleMap.set(role, entry);
  }

  return {
    period: 'day',
    date: dateStr,
    totalEmployees,
    presentCount,
    strangerCount: Number(strangerRow[0]?.count ?? 0n),
    avgDurationMinutes:
      avgRow[0]?.avg != null ? Math.round(Number(avgRow[0].avg) / 60) : null,
    attendanceByHour: hourlyRows.map((r) => ({
      hour: Number(r.hour),
      count: Number(r.count),
    })),
    roleBreakdown: [...roleMap.entries()].map(([role, v]) => ({
      role,
      present: v.present,
      total: v.total,
    })),
  };
}

// ─── Month ────────────────────────────────────────────────────────────────────

async function monthAnalytics(yearMonth: string) {
  const [year, month] = yearMonth.split('-').map(Number);
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 1));

  const [dailyAtt, dailyStr, totalEmployees] = await Promise.all([
    db.$queryRaw<Array<{ date: Date; present: bigint }>>`
      SELECT work_date AS date, COUNT(*)::bigint AS present
      FROM attendance_records
      WHERE work_date >= ${start}::date AND work_date < ${end}::date
        AND status <> 'absent'
      GROUP BY work_date ORDER BY work_date
    `,
    db.$queryRaw<Array<{ date: Date; count: bigint }>>`
      SELECT DATE(first_seen_at) AS date, COUNT(*)::bigint AS count
      FROM strangers
      WHERE first_seen_at >= ${start} AND first_seen_at < ${end}
      GROUP BY DATE(first_seen_at) ORDER BY date
    `,
    db.employee.count({ where: { isActive: true } }),
  ]);

  const attMap = new Map(dailyAtt.map((r) => [toDateStr(r.date), Number(r.present)]));
  const strMap = new Map(dailyStr.map((r) => [toDateStr(r.date), Number(r.count)]));

  // Fill every day in the month
  const days = daysInMonth(year, month);
  const attendanceSeries = days.map((d) => {
    const present = attMap.get(d) ?? 0;
    return { date: d, present, total: totalEmployees, rate: totalEmployees > 0 ? Math.round((present / totalEmployees) * 100) : 0 };
  });
  const strangerSeries = days.map((d) => ({ date: d, count: strMap.get(d) ?? 0 }));

  return { period: 'month', yearMonth, totalEmployees, attendanceSeries, strangerSeries };
}

// ─── Year ─────────────────────────────────────────────────────────────────────

async function yearAnalytics(year: number) {
  const start = new Date(Date.UTC(year, 0, 1));
  const end = new Date(Date.UTC(year + 1, 0, 1));

  const [monthlyAtt, monthlyStr, workdayRows, totalEmployees] = await Promise.all([
    db.$queryRaw<Array<{ month: number; present: bigint }>>`
      SELECT EXTRACT(MONTH FROM work_date)::int AS month, COUNT(*)::bigint AS present
      FROM attendance_records
      WHERE work_date >= ${start}::date AND work_date < ${end}::date AND status <> 'absent'
      GROUP BY month ORDER BY month
    `,
    db.$queryRaw<Array<{ month: number; count: bigint }>>`
      SELECT EXTRACT(MONTH FROM first_seen_at)::int AS month, COUNT(*)::bigint AS count
      FROM strangers
      WHERE first_seen_at >= ${start} AND first_seen_at < ${end}
      GROUP BY month ORDER BY month
    `,
    db.$queryRaw<Array<{ month: number; workdays: bigint }>>`
      SELECT EXTRACT(MONTH FROM work_date)::int AS month,
             COUNT(DISTINCT work_date)::bigint AS workdays
      FROM attendance_records
      WHERE work_date >= ${start}::date AND work_date < ${end}::date
      GROUP BY month
    `,
    db.employee.count({ where: { isActive: true } }),
  ]);

  const attMap = new Map(monthlyAtt.map((r) => [Number(r.month), Number(r.present)]));
  const strMap = new Map(monthlyStr.map((r) => [Number(r.month), Number(r.count)]));
  const wdMap = new Map(workdayRows.map((r) => [Number(r.month), Number(r.workdays)]));

  const attendanceSeries = Array.from({ length: 12 }, (_, i) => {
    const m = i + 1;
    const present = attMap.get(m) ?? 0;
    const workdays = wdMap.get(m) ?? 0;
    const maxPossible = workdays * totalEmployees;
    return {
      month: m,
      present,
      absent: maxPossible > present ? maxPossible - present : 0,
      rate: maxPossible > 0 ? Math.round((present / maxPossible) * 100) : 0,
    };
  });
  const strangerSeries = Array.from({ length: 12 }, (_, i) => ({
    month: i + 1,
    count: strMap.get(i + 1) ?? 0,
  }));

  return { period: 'year', year, totalEmployees, attendanceSeries, strangerSeries };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function toDateStr(d: Date | string): string {
  const dt = d instanceof Date ? d : new Date(d);
  return dt.toISOString().split('T')[0];
}

function daysInMonth(year: number, month: number): string[] {
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => {
    const dd = String(i + 1).padStart(2, '0');
    const mm = String(month).padStart(2, '0');
    return `${year}-${mm}-${dd}`;
  });
}

// ─── Controller ───────────────────────────────────────────────────────────────

export const dashboard = asyncHandler(async (req: Request, res: Response) => {
  const { period = 'day', date, month, year } = req.query as Record<string, string>;

  const today = toDateStr(new Date());

  let data: unknown;
  if (period === 'year') {
    const y = year ? parseInt(year, 10) : new Date().getFullYear();
    data = await yearAnalytics(Number.isFinite(y) ? y : new Date().getFullYear());
  } else if (period === 'month') {
    const ym = month ?? today.slice(0, 7);
    data = await monthAnalytics(ym);
  } else {
    data = await dayAnalytics(date ?? today);
  }

  res.json({ success: true, data });
});
