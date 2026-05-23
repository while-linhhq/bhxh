import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Eye } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { DataTable, type Column } from '@/components/ui/data-table';
import { FilterField, TableFilterBar } from '@/components/ui/table-filter-bar';
import { Badge } from '@/components/ui/badge';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { asArray } from '@/utils/as-array';
import { AttendanceDetailModal } from '../components/AttendanceDetailModal';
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
  if (status === 'late') return t('common:status.late');
  return t('common:status.present');
}

function presenceVariant(status: AttendanceRecord['status']): 'present' | 'absent' | 'late' {
  if (status === 'absent') return 'absent';
  if (status === 'late') return 'late';
  return 'present';
}

type AttendanceRow = AttendanceRecord & { rowIndex: number };

export function AttendanceView() {
  const { t } = useTranslation(['attendance', 'common']);
  const dash = t('common:dash');
  const today = format(new Date(), 'yyyy-MM-dd');

  const [searchParams, setSearchParams] = useSearchParams();
  const date = searchParams.get('date') ?? today;
  const searchDraft = searchParams.get('q') ?? '';
  const debouncedSearch = useDebouncedValue(searchDraft);
  const departmentFilter = searchParams.get('department') ?? '';
  const statusFilter = searchParams.get('status') ?? '';

  const [detailId, setDetailId] = useState<string | null>(null);

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next, { replace: true });
  };

  const { data, isLoading } = useQuery({
    queryKey: ['attendance', 'list', date],
    queryFn: () => api.listAttendance({ date }),
  });
  const records = useMemo(() => asArray<AttendanceRecord>(data), [data]);

  const departments = useMemo(() => {
    const set = new Set<string>();
    for (const r of records) {
      if (r.employee.department) set.add(r.employee.department);
    }
    return [...set].sort();
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    return records.filter((r) => {
      if (statusFilter && r.status !== statusFilter) return false;
      if (departmentFilter && (r.employee.department ?? '') !== departmentFilter) return false;
      if (!q) return true;
      return r.employee.fullName.toLowerCase().includes(q);
    });
  }, [records, debouncedSearch, departmentFilter, statusFilter]);

  const tableRows: AttendanceRow[] = useMemo(
    () => filteredRecords.map((row, index) => ({ ...row, rowIndex: index + 1 })),
    [filteredRecords],
  );

  const columns: Column<AttendanceRow>[] = useMemo(
    () => [
      {
        key: 'rowNum',
        header: t('attendance:columns.rowNum'),
        width: '52px',
        render: (r) => <span className="text-neutral-500 tabular-nums">{r.rowIndex}</span>,
      },
      {
        key: 'fullName',
        header: t('attendance:columns.fullName'),
        render: (r) => r.employee.fullName,
      },
      {
        key: 'department',
        header: t('attendance:columns.department'),
        render: (r) => r.employee.department ?? dash,
      },
      {
        key: 'firstSeenAt',
        header: t('attendance:columns.checkIn'),
        render: (r) => formatTime(r.firstSeenAt, dash),
      },
      {
        key: 'lastSeenAt',
        header: t('attendance:columns.checkOut'),
        render: (r) => formatTime(r.lastSeenAt, dash),
      },
      {
        key: 'duration',
        header: t('attendance:columns.duration'),
        render: (r) => formatDuration(r.totalDurationSeconds, dash),
      },
      {
        key: 'firstCamera',
        header: t('attendance:columns.cameraIn'),
        render: (r) => r.firstCamera ?? dash,
      },
      {
        key: 'status',
        header: t('common:table.status'),
        render: (r) => (
          <Badge variant={presenceVariant(r.status)}>{presenceLabel(r.status, t)}</Badge>
        ),
      },
      {
        key: 'actions',
        header: t('common:table.actions'),
        width: '100px',
        render: (r) => (
          <button
            type="button"
            className="inline-flex items-center gap-1 text-xs text-primary-700 hover:text-primary-900 font-medium"
            onClick={() => setDetailId(r.id)}
            data-testid="attendance-detail-btn"
          >
            <Eye size={14} />
            {t('attendance:actions.viewDetail')}
          </button>
        ),
      },
    ],
    [t, dash],
  );

  const presentCount = filteredRecords.filter((r) => r.status !== 'absent').length;
  const isToday = date === today;
  const presentSummaryKey = isToday
    ? 'attendance:summary.presentToday'
    : 'attendance:summary.presentOnDate';

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">{t('attendance:title')}</h1>
      </div>

      <div className="px-6">
        <div className="flex gap-4 mb-5">
          <div className="card px-5 py-3 flex items-center gap-3">
            <span className="text-2xl font-bold text-primary-700">{filteredRecords.length}</span>
            <span className="text-sm text-neutral-500">{t('attendance:summary.total')}</span>
          </div>
          <div className="card px-5 py-3 flex items-center gap-3">
            <span className="text-2xl font-bold text-success-600">{presentCount}</span>
            <span className="text-sm text-neutral-500">{t(presentSummaryKey)}</span>
          </div>
        </div>

        <div className="card">
          <TableFilterBar>
            <FilterField label={t('common:table.date')}>
              <input
                type="date"
                value={date}
                onChange={(e) => setFilter('date', e.target.value)}
                className="form-input"
              />
            </FilterField>
            <FilterField label={t('attendance:filters.search')} className="max-w-[14rem]">
              <input
                type="search"
                className="form-input"
                value={searchDraft}
                onChange={(e) => setFilter('q', e.target.value)}
                placeholder={t('attendance:filters.searchPlaceholder')}
              />
            </FilterField>
            <FilterField label={t('attendance:columns.department')}>
              <select
                className="form-select"
                value={departmentFilter}
                onChange={(e) => setFilter('department', e.target.value)}
              >
                <option value="">{t('attendance:filters.all')}</option>
                {departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </FilterField>
            <FilterField label={t('common:table.status')}>
              <select
                className="form-select"
                value={statusFilter}
                onChange={(e) => setFilter('status', e.target.value)}
              >
                <option value="">{t('attendance:filters.all')}</option>
                <option value="present">{t('common:status.present')}</option>
                <option value="late">{t('common:status.late')}</option>
                <option value="absent">{t('common:status.absent')}</option>
              </select>
            </FilterField>
          </TableFilterBar>
          <DataTable
            columns={columns}
            data={tableRows}
            isLoading={isLoading}
            rowKey={(r) => r.id}
            emptyMessage={t('attendance:empty')}
          />
        </div>
      </div>

      <AttendanceDetailModal recordId={detailId} onClose={() => setDetailId(null)} />
    </div>
  );
}
