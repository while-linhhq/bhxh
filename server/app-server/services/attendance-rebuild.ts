import { db } from './db.js';

/**
 * Recompute attendance_records from subject_visits after identity migration.
 */
export async function rebuildAttendanceForEmployeeDates(
  employeeId: string,
  workDates: string[],
): Promise<void> {
  for (const dateStr of workDates) {
    const workDate = new Date(dateStr);
    if (Number.isNaN(workDate.getTime())) {
      continue;
    }

    await db.$executeRaw`
      INSERT INTO attendance_records
        (employee_id, work_date, first_seen_at, last_seen_at,
         first_camera, last_camera, status)
      SELECT
        ${employeeId}::uuid,
        ${workDate}::date,
        MIN(entered_at),
        MAX(COALESCE(exited_at, now())),
        (array_agg(camera_id ORDER BY entered_at ASC))[1],
        (array_agg(camera_id ORDER BY entered_at DESC))[1],
        'present'
      FROM subject_visits
      WHERE identity_id = ${employeeId}
        AND identity_type = 'employee'
        AND entered_at::date = ${workDate}::date
      ON CONFLICT (employee_id, work_date)
      DO UPDATE SET
        first_seen_at = EXCLUDED.first_seen_at,
        last_seen_at = EXCLUDED.last_seen_at,
        first_camera = EXCLUDED.first_camera,
        last_camera = EXCLUDED.last_camera,
        total_duration_seconds = (
          SELECT COALESCE(SUM(
            EXTRACT(EPOCH FROM (COALESCE(sv.exited_at, now()) - sv.entered_at))
          ), 0)::INTEGER
          FROM subject_visits sv
          WHERE sv.identity_id = ${employeeId}
            AND sv.identity_type = 'employee'
            AND sv.entered_at::date = ${workDate}::date
        )
    `;
  }
}
