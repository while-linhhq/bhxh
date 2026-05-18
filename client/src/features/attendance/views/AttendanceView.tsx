import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { useTranslation } from 'react-i18next';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Badge } from '@/components/ui/badge';
import { asArray } from '@/utils/as-array';
import type { AttendanceRecord } from '../types/attendance.types';
import * as api from '../services/attendance-api';

function formatTime(iso: string | null, dash: string) {
  if (!iso) return dash;
  return format(new Date(iso), 'HH:mm:ss');
}

function formatDuration(seconds: number | null, dash: string) {
  if (!seconds) return dash;
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return `${h}h ${m}m`;
}

function presenceLabel(status: AttendanceRecord['status'], t: (key: string) => string) {
  if (status === 'absent') return t('common:status.absent');
  return t('common:status.present');
}

function presenceVariant(status: AttendanceRecord['status']): 'present' | 'absent' {
  return status === 'absent' ? 'absent' : 'present';
}

export function AttendanceView() {
  const { t } = useTranslation(['attendance', 'common']);
  const dash = t('common:dash');
  const today = format(new Date(), 'yyyy-MM-dd');
  const [date, setDate] = useState(today);

  const { data, isLoading } = useQuery({
    queryKey: ['attendance', 'list', date],
    queryFn: () => api.listAttendance({ date }),
  });
  const records = useMemo(() => asArray<AttendanceRecord>(data), [data]);

  const columns: Column<AttendanceRecord>[] = useMemo(
    () => [
      { key: 'employeeId', header: t('attendance:columns.employeeId'), width: '90px' },
      { key: 'fullName', header: t('attendance:columns.fullName'), render: (r) => r.employee.fullName },
      { key: 'department', header: t('attendance:columns.department'), render: (r) => r.employee.department ?? dash },
      { key: 'firstSeenAt', header: t('attendance:columns.checkIn'), render: (r) => formatTime(r.firstSeenAt, dash) },
      { key: 'lastSeenAt', header: t('attendance:columns.checkOut'), render: (r) => formatTime(r.lastSeenAt, dash) },
      { key: 'duration', header: t('attendance:columns.duration'), render: (r) => formatDuration(r.totalDurationSeconds, dash) },
      { key: 'firstCamera', header: t('attendance:columns.cameraIn'), render: (r) => r.firstCamera ?? dash },
      {
        key: 'status',
        header: t('common:table.status'),
        render: (r) => (
          <Badge variant={presenceVariant(r.status)}>
            {presenceLabel(r.status, t)}
          </Badge>
        ),
      },
    ],
    [t, dash],
  );

  const presentCount = records.filter((r) => r.status !== 'absent').length;
  const isToday = date === today;
  const presentSummaryKey = isToday ? 'attendance:summary.presentToday' : 'attendance:summary.presentOnDate';

  return (
    <div>
      <div className="page-header flex items-center justify-between">
        <h1 className="page-title">{t('attendance:title')}</h1>
        <div className="flex items-center gap-3">
          <label className="text-xs font-semibold text-neutral-600">{t('common:table.date')}:</label>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="form-input !w-auto" />
        </div>
      </div>

      <div className="px-6">
        <div className="flex gap-4 mb-5">
          <div className="card px-5 py-3 flex items-center gap-3">
            <span className="text-2xl font-bold text-primary-700">{records.length}</span>
            <span className="text-sm text-neutral-500">{t('attendance:summary.total')}</span>
          </div>
          <div className="card px-5 py-3 flex items-center gap-3">
            <span className="text-2xl font-bold text-success-600">{presentCount}</span>
            <span className="text-sm text-neutral-500">{t(presentSummaryKey)}</span>
          </div>
        </div>

        <div className="card">
          <DataTable
            columns={columns}
            data={records}
            isLoading={isLoading}
            rowKey={(r) => r.id}
            emptyMessage={t('attendance:empty')}
          />
        </div>
      </div>
    </div>
  );
}
