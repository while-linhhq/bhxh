import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format } from 'date-fns';
import { AlertTriangle, MapPin, ScanFace, Trash2, UserCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { DataTable, type Column } from '@/components/ui/data-table';
import { FilterField, TableFilterBar } from '@/components/ui/table-filter-bar';
import { listCameras } from '@/features/cameras';
import {
  deleteSubjectVisit,
  getTraceStrangers,
  type SubjectVisit,
} from '@/features/trace';
import { PATHS } from '@/router/paths';
import { resolveStorageUrl } from '@/services/storage-url';
import { useAuthStore } from '@/features/auth/store/auth-store';
import { canManageEmployees } from '@/utils/roles';
import { deleteStranger, getStrangersList } from '../services/strangers-api';
import type { Stranger } from '../types/stranger.types';
import { FaceCompareModal } from '../components/FaceCompareModal';
import { StrangerConfirmModal } from '../components/StrangerConfirmModal';

type StrangerTab = 'strangers' | 'unconfirmed';

export function StrangersView() {
  const { t } = useTranslation(['strangers', 'common']);
  const dash = t('common:dash');
  const qc = useQueryClient();
  const role = useAuthStore((s) => s.user?.role);
  const canConfirm = canManageEmployees(role);
  const today = format(new Date(), 'yyyy-MM-dd');

  const [searchParams, setSearchParams] = useSearchParams();
  const tab: StrangerTab = searchParams.get('tab') === 'unconfirmed' ? 'unconfirmed' : 'strangers';
  const dateFilter = searchParams.get('date') ?? today;
  const cameraFilter = searchParams.get('camera') ?? '';
  const resolvedFilter = searchParams.get('resolved') ?? '';

  const [compareTarget, setCompareTarget] = useState<Stranger | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<Stranger | null>(null);
  const [deleteStrangerTarget, setDeleteStrangerTarget] = useState<Stranger | null>(null);
  const [deleteVisitTarget, setDeleteVisitTarget] = useState<SubjectVisit | null>(null);

  const setFilter = (key: string, value: string) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next, { replace: true });
  };

  const selectTab = (next: StrangerTab) => {
    const nextParams = new URLSearchParams(searchParams);
    if (next === 'unconfirmed') nextParams.set('tab', 'unconfirmed');
    else nextParams.delete('tab');
    setSearchParams(nextParams, { replace: true });
  };

  const listParams = {
    limit: 100,
    date: dateFilter,
    cameraId: cameraFilter || undefined,
    resolved:
      resolvedFilter === 'true' ? true : resolvedFilter === 'false' ? false : undefined,
  };

  const { data: strangersResult, isLoading: loadingS } = useQuery({
    queryKey: ['strangers-list', listParams],
    queryFn: () => getStrangersList(listParams),
    refetchInterval: 30_000,
    enabled: tab === 'strangers',
  });

  const { data: unconfirmed = [], isLoading: loadingU } = useQuery({
    queryKey: ['trace-unconfirmed', dateFilter, cameraFilter],
    queryFn: () =>
      getTraceStrangers({
        date: dateFilter,
        identityType: 'unknown',
        cameraId: cameraFilter || undefined,
      }),
    refetchInterval: 30_000,
    enabled: tab === 'unconfirmed',
  });

  const { data: cameras = [] } = useQuery({
    queryKey: ['cameras'],
    queryFn: listCameras,
    staleTime: 60_000,
  });

  const deleteStrangerMutation = useMutation({
    mutationFn: deleteStranger,
    onSuccess: () => {
      toast.success(t('strangers:toast.deleted'));
      qc.invalidateQueries({ queryKey: ['strangers-list'] });
      setDeleteStrangerTarget(null);
    },
    onError: (err: Error) => toast.error(t('common:error.generic', { message: err.message })),
  });

  const deleteVisitMutation = useMutation({
    mutationFn: deleteSubjectVisit,
    onSuccess: () => {
      toast.success(t('strangers:toast.visitDeleted'));
      qc.invalidateQueries({ queryKey: ['trace-unconfirmed'] });
      setDeleteVisitTarget(null);
    },
    onError: (err: Error) => toast.error(t('common:error.generic', { message: err.message })),
  });

  const strangers = strangersResult?.data ?? [];

  const strangerColumns: Column<Stranger & { rowIndex: number }>[] = useMemo(
    () => [
      {
        key: 'rowNum',
        header: t('strangers:columns.rowNum'),
        width: '52px',
        render: (r) => <span className="text-neutral-500 tabular-nums">{r.rowIndex}</span>,
      },
      {
        key: 'id',
        header: t('strangers:columns.strangerId'),
        render: (r) => (
          <span
            className="font-mono text-xs text-neutral-700 break-all max-w-[12rem] inline-block"
            title={r.id}
            data-testid="stranger-row-id"
          >
            {r.id}
          </span>
        ),
      },
      {
        key: 'snapshot',
        header: t('strangers:columns.snapshot'),
        render: (r) => {
          const src = resolveStorageUrl(r.snapshotUrl ?? r.bodySnapshotUrl);
          return src ? (
            <img
              src={src}
              alt=""
              className="w-10 h-10 rounded object-cover border border-neutral-200"
            />
          ) : (
            <span className="text-neutral-400 text-xs">{dash}</span>
          );
        },
      },
      {
        key: 'firstSeenAt',
        header: t('strangers:columns.time'),
        render: (r) => format(new Date(r.firstSeenAt), 'HH:mm:ss dd/MM/yyyy'),
      },
      {
        key: 'firstCamera',
        header: t('strangers:columns.camera'),
        render: (r) => r.firstCameraName ?? r.firstCamera ?? dash,
      },
      {
        key: 'confirmationStatus',
        header: t('strangers:columns.status'),
        render: (r) => (
          <Badge variant={r.isResolved ? 'enrolled' : 'pending'}>
            {r.isResolved ? t('strangers:status.confirmed') : t('strangers:status.unconfirmed')}
          </Badge>
        ),
      },
      {
        key: 'actions',
        header: t('common:table.actions'),
        render: (r) => (
          <div className="flex items-center gap-2 flex-wrap">
            {canConfirm ? (
              <button
                type="button"
                className="inline-flex items-center gap-1 text-xs text-emerald-700 hover:text-emerald-900 font-medium"
                onClick={() => setConfirmTarget(r)}
                data-testid="stranger-confirm-btn"
              >
                <UserCheck size={14} />
                {t('strangers:columns.confirm')}
              </button>
            ) : null}
            <Link
              to={`${PATHS.trace}?tab=stranger&identity=${r.id}&date=${dateFilter}`}
              className="inline-flex items-center gap-1 text-xs text-neutral-600 hover:text-primary-800 font-medium"
              data-testid="stranger-journey-link"
            >
              <MapPin size={14} />
              {t('strangers:columns.journey')}
            </Link>
            <button
              type="button"
              className="inline-flex items-center gap-1 text-xs text-primary-700 hover:text-primary-900 font-medium"
              onClick={() => setCompareTarget(r)}
              data-testid="stranger-compare-btn"
            >
              <ScanFace size={14} />
              {t('strangers:columns.compare')}
            </button>
            <button
              type="button"
              className="btn-icon text-danger-600"
              title={t('common:actions.delete')}
              onClick={() => setDeleteStrangerTarget(r)}
              data-testid="stranger-delete-btn"
            >
              <Trash2 size={15} />
            </button>
          </div>
        ),
      },
    ],
    [t, dash, canConfirm],
  );

  const unconfirmedColumns: Column<SubjectVisit & { rowIndex: number }>[] = useMemo(
    () => [
      {
        key: 'rowNum',
        header: t('strangers:columns.rowNum'),
        width: '52px',
        render: (r) => <span className="text-neutral-500 tabular-nums">{r.rowIndex}</span>,
      },
      {
        key: 'visitId',
        header: t('strangers:columns.visitId'),
        render: (r) => (
          <span
            className="font-mono text-xs text-neutral-700 break-all max-w-[12rem] inline-block"
            title={r.id}
            data-testid="unconfirmed-visit-id"
          >
            {r.id}
          </span>
        ),
      },
      {
        key: 'snapshot',
        header: t('strangers:columns.snapshot'),
        render: (r) => {
          const src = resolveStorageUrl(r.snapshotUrl);
          return src ? (
            <img
              src={src}
              alt=""
              className="w-10 h-10 rounded object-cover border border-neutral-200"
            />
          ) : (
            <span className="text-neutral-400 text-xs">{dash}</span>
          );
        },
      },
      {
        key: 'globalTrackId',
        header: t('strangers:columns.globalTrack'),
        render: (r) => (
          <span className="font-mono text-xs break-all max-w-[10rem] inline-block" title={r.globalTrackId}>
            {r.globalTrackId}
          </span>
        ),
      },
      {
        key: 'identityId',
        header: t('strangers:columns.subjectId'),
        render: (r) => (
          <span className="font-mono text-xs text-neutral-500 break-all max-w-[10rem] inline-block">
            {r.identityId ?? dash}
          </span>
        ),
      },
      {
        key: 'cameraId',
        header: t('strangers:columns.camera'),
        render: (r) => r.cameraName ?? r.cameraId ?? dash,
      },
      {
        key: 'enteredAt',
        header: t('strangers:columns.time'),
        render: (r) => format(new Date(r.enteredAt), 'HH:mm:ss dd/MM/yyyy'),
      },
      {
        key: 'confirmationStatus',
        header: t('strangers:columns.status'),
        render: () => (
          <Badge variant="pending">{t('strangers:status.unconfirmed')}</Badge>
        ),
      },
      {
        key: 'actions',
        header: t('common:table.actions'),
        render: (r) => (
          <button
            type="button"
            className="btn-icon text-danger-600"
            title={t('common:actions.delete')}
            onClick={() => setDeleteVisitTarget(r)}
            data-testid="unconfirmed-delete-btn"
          >
            <Trash2 size={15} />
          </button>
        ),
      },
    ],
    [t, dash],
  );

  const strangerRows = strangers.map((row, index) => ({ ...row, rowIndex: index + 1 }));
  const unconfirmedRows = unconfirmed.map((row, index) => ({ ...row, rowIndex: index + 1 }));

  return (
    <div>
      <div className="page-header flex items-center gap-4">
        <AlertTriangle size={20} className="text-accent-500" />
        <h1 className="page-title">{t('strangers:title')}</h1>
      </div>

      <div className="px-6">
        <div className="flex gap-1 mb-5 border-b border-neutral-200">
          <button
            type="button"
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${tab === 'strangers' ? 'border-primary-700 text-primary-700' : 'border-transparent text-neutral-500 hover:text-neutral-700'}`}
            onClick={() => selectTab('strangers')}
          >
            {t('strangers:tabs.today')}
          </button>
          <button
            type="button"
            className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${tab === 'unconfirmed' ? 'border-accent-500 text-accent-600' : 'border-transparent text-neutral-500 hover:text-neutral-700'}`}
            onClick={() => selectTab('unconfirmed')}
          >
            {t('strangers:tabs.unconfirmed')}
          </button>
        </div>

        <div className="card">
          <TableFilterBar>
            <FilterField label={t('common:table.date')}>
              <input
                type="date"
                className="form-input"
                value={dateFilter}
                onChange={(e) => setFilter('date', e.target.value)}
              />
            </FilterField>
            <FilterField label={t('strangers:columns.camera')}>
              <select
                className="form-select"
                value={cameraFilter}
                onChange={(e) => setFilter('camera', e.target.value)}
              >
                <option value="">{t('strangers:filters.allCameras')}</option>
                {cameras.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </FilterField>
            {tab === 'strangers' && (
              <FilterField label={t('strangers:columns.status')}>
                <select
                  className="form-select"
                  value={resolvedFilter}
                  onChange={(e) => setFilter('resolved', e.target.value)}
                >
                  <option value="">{t('strangers:filters.all')}</option>
                  <option value="false">{t('strangers:status.unconfirmed')}</option>
                  <option value="true">{t('strangers:status.confirmed')}</option>
                </select>
              </FilterField>
            )}
          </TableFilterBar>

          {tab === 'strangers' ? (
            <DataTable
              columns={strangerColumns}
              data={strangerRows}
              isLoading={loadingS}
              rowKey={(r) => r.id}
              emptyMessage={t('common:table.empty')}
            />
          ) : (
            <DataTable
              columns={unconfirmedColumns}
              data={unconfirmedRows}
              isLoading={loadingU}
              rowKey={(r) => r.id}
              emptyMessage={t('strangers:unconfirmed.empty')}
            />
          )}
        </div>
      </div>

      <FaceCompareModal
        stranger={compareTarget}
        workDate={dateFilter}
        onClose={() => setCompareTarget(null)}
      />
      <StrangerConfirmModal stranger={confirmTarget} onClose={() => setConfirmTarget(null)} />

      <ConfirmDialog
        isOpen={!!deleteStrangerTarget}
        title={t('strangers:confirm.deleteTitle')}
        message={t('strangers:confirm.deleteMessage')}
        confirmLabel={t('common:actions.delete')}
        danger
        isLoading={deleteStrangerMutation.isPending}
        onCancel={() => setDeleteStrangerTarget(null)}
        onConfirm={() => deleteStrangerTarget && deleteStrangerMutation.mutate(deleteStrangerTarget.id)}
      />

      <ConfirmDialog
        isOpen={!!deleteVisitTarget}
        title={t('strangers:confirm.deleteVisitTitle')}
        message={t('strangers:confirm.deleteVisitMessage')}
        confirmLabel={t('common:actions.delete')}
        danger
        isLoading={deleteVisitMutation.isPending}
        onCancel={() => setDeleteVisitTarget(null)}
        onConfirm={() => deleteVisitTarget && deleteVisitMutation.mutate(deleteVisitTarget.id)}
      />
    </div>
  );
}
