export interface AttendanceRecord {
  id: string;
  employeeId: string;
  workDate: string;
  firstSeenAt: string | null;
  lastSeenAt: string | null;
  firstCamera: string | null;
  lastCamera: string | null;
  totalDurationSeconds: number | null;
  status: 'present' | 'late' | 'absent';
  employee: { fullName: string; department: string | null };
}
