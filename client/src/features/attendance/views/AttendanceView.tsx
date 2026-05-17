import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Badge } from '@/components/ui/badge';
import { asArray } from '@/utils/as-array';
import type { AttendanceRecord } from '../types/attendance.types';
import * as api from '../services/attendance-api';

function formatTime(iso: string | null) {
  if (!iso) return '—';
  return format(new Date(iso), 'HH:mm:ss');
}

function formatDuration(seconds: number | null) {
  if (!seconds) return '—';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return `${h}h ${m}m`;
}

export function AttendanceView() {
  const today = format(new Date(), 'yyyy-MM-dd');
  const [date, setDate] = useState(today);

  const { data, isLoading } = useQuery({
    queryKey: ['attendance', 'list', date],
    queryFn: () => api.listAttendance({ date }),
  });
  const records = useMemo(() => asArray<AttendanceRecord>(data), [data]);

  const COLUMNS: Column<AttendanceRecord>[] = [
    { key: 'employeeId', header: 'Mã NV', width: '90px' },
    { key: 'fullName', header: 'Họ và tên', render: (r) => r.employee.fullName },
    { key: 'department', header: 'Phòng ban', render: (r) => r.employee.department ?? '—' },
    { key: 'firstSeenAt', header: 'Giờ vào', render: (r) => formatTime(r.firstSeenAt) },
    { key: 'lastSeenAt', header: 'Giờ ra', render: (r) => formatTime(r.lastSeenAt) },
    { key: 'duration', header: 'Thời gian', render: (r) => formatDuration(r.totalDurationSeconds) },
    { key: 'firstCamera', header: 'Camera vào', render: (r) => r.firstCamera ?? '—' },
    {
      key: 'status', header: 'Trạng thái',
      render: (r) => (
        <Badge variant={r.status as 'present' | 'late' | 'absent'}>
          {{ present: 'Có mặt', late: 'Đi muộn', absent: 'Vắng' }[r.status]}
        </Badge>
      ),
    },
  ];

  const present = records.filter((r) => r.status === 'present').length;
  const late = records.filter((r) => r.status === 'late').length;

  return (
    <div>
      <div className="page-header flex items-center justify-between">
        <h1 className="page-title">Chấm công</h1>
        <div className="flex items-center gap-3">
          <label className="text-xs font-semibold text-neutral-600">Ngày:</label>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="form-input !w-auto" />
        </div>
      </div>

      <div className="px-6">
        {/* Summary */}
        <div className="flex gap-4 mb-5">
          <div className="card px-5 py-3 flex items-center gap-3">
            <span className="text-2xl font-bold text-primary-700">{records.length}</span>
            <span className="text-sm text-neutral-500">Tổng</span>
          </div>
          <div className="card px-5 py-3 flex items-center gap-3">
            <span className="text-2xl font-bold text-success-600">{present}</span>
            <span className="text-sm text-neutral-500">Có mặt</span>
          </div>
          <div className="card px-5 py-3 flex items-center gap-3">
            <span className="text-2xl font-bold text-warning-500">{late}</span>
            <span className="text-sm text-neutral-500">Đi muộn</span>
          </div>
        </div>

        <div className="card">
          <DataTable columns={COLUMNS} data={records} isLoading={isLoading} rowKey={(r) => r.id} emptyMessage="Không có dữ liệu chấm công cho ngày này" />
        </div>
      </div>
    </div>
  );
}
