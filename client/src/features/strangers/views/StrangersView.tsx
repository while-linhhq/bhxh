import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { AlertTriangle, ScanFace } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@/components/ui/badge';
import { DataTable, type Column } from '@/components/ui/data-table';
import { getLongStayAlerts } from '@/features/trace/services/trace-api';
import type { SubjectVisit } from '@/features/trace/types/trace.types';
import { resolveStorageUrl } from '@/services/storage-url';
import { getStrangersList } from '../services/strangers-api';
import type { Stranger } from '../types/stranger.types';
import { FaceCompareModal } from '../components/FaceCompareModal';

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
  const [tab, setTab] = useState<'strangers' | 'alerts'>('strangers');
  const [compareTarget, setCompareTarget] = useState<Stranger | null>(null);

  const { data: strangersResult, isLoading: loadingS } = useQuery({
    queryKey: ['strangers-list'],
    queryFn: () => getStrangersList({ limit: 100 }),
    refetchInterval: 30_000,
    enabled: tab === 'strangers',
  });

  const { data: alerts = [], isLoading: loadingA } = useQuery({
    queryKey: ['long-stay-alerts'],
    queryFn: () => getLongStayAlerts(10),
    refetchInterval: 30_000,
    enabled: tab === 'alerts',
  });

  const strangers = strangersResult?.data ?? [];

  const strangerColumns: Column<Stranger>[] = useMemo(
    () => [
      {
        key: 'snapshot',
        header: t('strangers:columns.snapshot'),
        render: (r) => {
          const src = resolveStorageUrl(r.snapshotUrl);
          return src ? (
            <img
              src={src}
              alt="face"
              className="w-10 h-10 rounded object-cover border border-neutral-200"
            />
          ) : (
            <span className="text-neutral-400 text-xs">{dash}</span>
          );
        },
      },
      {
        key: 'id',
        header: t('strangers:columns.strangerId'),
        render: (r) => (
          <span
            className="font-mono text-xs text-neutral-700 break-all max-w-[11rem] inline-block"
            title={r.id}
            data-testid="stranger-row-id"
          >
            {r.id}
          </span>
        ),
      },
      {
        key: 'firstSeenAt',
        header: t('strangers:columns.time'),
        render: (r) => format(new Date(r.firstSeenAt), 'HH:mm:ss'),
      },
      {
        key: 'firstCamera',
        header: t('strangers:columns.camera'),
        render: (r) => r.firstCameraName ?? r.firstCamera ?? dash,
      },
      {
        key: 'isResolved',
        header: t('strangers:columns.status'),
        render: (r) => (
          <Badge variant={r.isResolved ? 'enrolled' : 'stranger'}>
            {r.isResolved ? t('strangers:status.resolved') : t('strangers:status.unresolved')}
          </Badge>
        ),
      },
      {
        key: 'compare',
        header: '',
        render: (r) => (
          <button
            className="inline-flex items-center gap-1 text-xs text-primary-700 hover:text-primary-900 font-medium transition-colors"
            onClick={() => setCompareTarget(r)}
            data-testid="stranger-compare-btn"
          >
            <ScanFace size={14} />
            {t('strangers:columns.compare')}
          </button>
        ),
      },
    ],
    [t, dash],
  );

  const alertColumns: Column<SubjectVisit>[] = useMemo(
    () => [
      {
        key: 'identityId',
        header: t('strangers:columns.subjectId'),
        render: (r) => r.identityId ?? dash,
      },
      {
        key: 'cameraId',
        header: t('strangers:columns.camera'),
        render: (r) => r.cameraName ?? r.cameraId ?? dash,
      },
      {
        key: 'enteredAt',
        header: t('strangers:columns.time'),
        render: (r) => format(new Date(r.enteredAt), 'HH:mm:ss'),
      },
      {
        key: 'duration',
        header: t('strangers:columns.duration'),
        render: (r) => formatDuration(r, stillHere),
      },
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
          {tab === 'strangers' ? (
            <DataTable
              columns={strangerColumns}
              data={strangers}
              isLoading={loadingS}
              rowKey={(r) => r.id}
              emptyMessage={t('common:table.empty')}
            />
          ) : (
            <DataTable
              columns={alertColumns}
              data={alerts}
              isLoading={loadingA}
              rowKey={(r) => r.id}
              emptyMessage={t('common:table.empty')}
            />
          )}
        </div>
      </div>

      <FaceCompareModal
        stranger={compareTarget}
        onClose={() => setCompareTarget(null)}
      />
    </div>
  );
}
