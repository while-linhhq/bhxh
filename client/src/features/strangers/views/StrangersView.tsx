import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { AlertTriangle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { DataTable, type Column } from '@/components/ui/data-table';
import type { SubjectVisit } from '@/features/trace/types/trace.types';
import { getStrangers, getLongStayAlerts } from '@/features/trace/services/trace-api';

function formatDuration(v: SubjectVisit, stillHere: string) {
  if (!v.exitedAt) return stillHere;
  const s = (new Date(v.exitedAt).getTime() - new Date(v.enteredAt).getTime()) / 1000;
  const m = Math.floor(s / 60);
  return `${m}p ${Math.floor(s % 60)}s`;
}

export function StrangersView() {
  const { t } = useTranslation(['strangers', 'common']);
  const dash = t('common:dash');
  const stillHere = t('common:status.stillHere');
  const today = format(new Date(), 'yyyy-MM-dd');
  const [tab, setTab] = useState<'strangers' | 'alerts'>('strangers');

  const { data: strangers = [], isLoading: loadingS } = useQuery({
    queryKey: ['strangers', today],
    queryFn: () => getStrangers(today),
    enabled: tab === 'strangers',
  });

  const { data: alerts = [], isLoading: loadingA } = useQuery({
    queryKey: ['long-stay-alerts'],
    queryFn: () => getLongStayAlerts(10),
    refetchInterval: 30_000,
    enabled: tab === 'alerts',
  });

  const columns: Column<SubjectVisit>[] = useMemo(
    () => [
      {
        key: 'identityType',
        header: t('strangers:columns.identityKind'),
        render: (r) => {
          const k = r.identityType;
          const label =
            k === 'stranger'
              ? t('strangers:identityKind.stranger')
              : k === 'unknown'
                ? t('strangers:identityKind.unknown')
                : t('strangers:identityKind.employee');
          return (
            <Badge variant={k === 'stranger' ? 'stranger' : k === 'unknown' ? 'pending' : 'enrolled'}>
              {label}
            </Badge>
          );
        },
      },
      { key: 'identityId', header: t('strangers:columns.subjectId'), render: (r) => r.identityId ?? dash },
      { key: 'globalTrackId', header: t('strangers:columns.globalTrack'), render: (r) => r.globalTrackId },
      { key: 'cameraId', header: t('strangers:columns.camera'), render: (r) => r.cameraId ?? dash },
      { key: 'enteredAt', header: t('strangers:columns.time'), render: (r) => format(new Date(r.enteredAt), 'HH:mm:ss') },
      { key: 'duration', header: t('strangers:columns.duration'), render: (r) => formatDuration(r, stillHere) },
    ],
    [t, dash, stillHere],
  );

  return (
    <div>
      <div className="page-header flex items-center gap-4">
        <AlertTriangle size={20} className="text-accent-500" />
        <h1 className="page-title">{t('strangers:title')}</h1>
      </div>

      <div className="px-6">
        <div className="flex gap-1 mb-5 border-b border-neutral-200">
          <button
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${tab === 'strangers' ? 'border-primary-700 text-primary-700' : 'border-transparent text-neutral-500 hover:text-neutral-700'}`}
            onClick={() => setTab('strangers')}
          >
            {t('strangers:tabs.today')}
          </button>
          <button
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${tab === 'alerts' ? 'border-danger-500 text-danger-600' : 'border-transparent text-neutral-500 hover:text-neutral-700'}`}
            onClick={() => setTab('alerts')}
          >
            {t('strangers:tabs.longStay')}
          </button>
        </div>

        <div className="card">
          <DataTable
            columns={columns}
            data={tab === 'strangers' ? strangers : alerts}
            isLoading={tab === 'strangers' ? loadingS : loadingA}
            rowKey={(r) => r.id}
            emptyMessage={t('common:table.empty')}
          />
        </div>
      </div>
    </div>
  );
}
