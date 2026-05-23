import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { format, formatDistanceToNow } from 'date-fns';
import { Camera, MapPin, Radio, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Spinner } from '@/components/ui/spinner';
import { FilterField, TableFilterBar } from '@/components/ui/table-filter-bar';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { useDateFnsLocale } from '@/hooks/use-date-fns-locale';
import { listCameras } from '@/features/cameras';
import { PATHS } from '@/router/paths';
import { resolveStorageUrl } from '@/services/storage-url';
import { formatDurationSeconds } from '@/utils/format-duration';
import { useLivePresenceRealtime } from '../hooks/use-live-presence-realtime';
import { getLiveView } from '../services/trace-api';
import type { LivePresenceKind, LivePresenceRow } from '../types/trace.types';

function liveDwellSeconds(enteredAt: string, nowMs: number): number {
  return Math.max(0, Math.floor((nowMs - new Date(enteredAt).getTime()) / 1000));
}

type LiveTab = 'employee' | 'stranger';

const PRESENCE_BADGE: Record<
  LivePresenceKind,
  'enrolled' | 'stranger' | 'pending'
> = {
  member: 'enrolled',
  stranger: 'stranger',
  pending_recognition: 'pending',
};

export function LiveView() {
  const { t, i18n } = useTranslation(['trace', 'common']);
  const locale = i18n.language;
  const dateFnsLocale = useDateFnsLocale();
  const today = format(new Date(), 'yyyy-MM-dd');
  const [tab, setTab] = useState<LiveTab>('employee');
  const [cameraFilter, setCameraFilter] = useState('');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search);
  const [clockMs, setClockMs] = useState(() => Date.now());

  useLivePresenceRealtime();

  useEffect(() => {
    const id = setInterval(() => setClockMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const { data: cameras = [] } = useQuery({
    queryKey: ['cameras'],
    queryFn: listCameras,
    staleTime: 60_000,
  });

  const identityTypeParam = tab === 'employee' ? 'employee' : 'strangers';

  const { data, isLoading, dataUpdatedAt } = useQuery({
    queryKey: ['trace-live', identityTypeParam, cameraFilter],
    queryFn: () =>
      getLiveView({
        identityType: identityTypeParam,
        cameraId: cameraFilter || undefined,
      }),
    refetchInterval: 15_000,
    staleTime: 0,
  });

  const items = data?.items ?? [];
  const summary = data?.summary;

  const filtered = useMemo(() => {
    const q = debouncedSearch.trim().toLowerCase();
    if (!q) return items;
    return items.filter((row) => {
      const hay = [
        row.displayName,
        row.identityId,
        row.globalTrackId,
        row.cameraName,
        row.department,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [items, debouncedSearch]);

  const columns: Column<LivePresenceRow>[] = useMemo(
    () => [
      {
        key: 'snapshot',
        header: t('trace:live.columns.snapshot'),
        width: '56px',
        render: (r) => {
          const src = resolveStorageUrl(r.snapshotUrl);
          return src ? (
            <img
              src={src}
              alt=""
              className="w-10 h-10 rounded object-cover border border-neutral-200"
            />
          ) : (
            <span className="text-neutral-300 text-lg">{r.presenceKind === 'member' ? '👤' : '❓'}</span>
          );
        },
      },
      {
        key: 'subject',
        header: t('trace:live.columns.subject'),
        render: (r) => (
          <div className="min-w-0">
            <p className="font-medium text-sm text-neutral-800 truncate">{r.displayName}</p>
            {r.department ? (
              <p className="text-xs text-neutral-500 truncate">{r.department}</p>
            ) : null}
            {r.identityId && r.presenceKind !== 'member' ? (
              <p className="text-xs font-mono text-neutral-400 truncate" title={r.identityId}>
                {r.identityId}
              </p>
            ) : null}
          </div>
        ),
      },
      {
        key: 'status',
        header: t('trace:live.columns.status'),
        render: (r) => (
          <Badge variant={PRESENCE_BADGE[r.presenceKind]}>
            {t(`trace:live.presenceKind.${r.presenceKind}`)}
          </Badge>
        ),
      },
      {
        key: 'camera',
        header: t('trace:live.columns.camera'),
        render: (r) => (
          <div>
            <p className="font-medium text-sm text-primary-800">{r.cameraName ?? '—'}</p>
            {r.cameraZone || r.cameraLocation ? (
              <p className="text-xs text-neutral-500">
                {[r.cameraZone, r.cameraLocation].filter(Boolean).join(' · ')}
              </p>
            ) : null}
          </div>
        ),
      },
      {
        key: 'entered',
        header: t('trace:live.columns.entered'),
        render: (r) => (
          <div className="text-sm tabular-nums">
            <p>{format(new Date(r.enteredAt), 'HH:mm:ss')}</p>
            <p className="text-xs text-neutral-400">
              {formatDistanceToNow(new Date(r.enteredAt), {
                addSuffix: true,
                locale: dateFnsLocale,
              })}
            </p>
          </div>
        ),
      },
      {
        key: 'dwell',
        header: t('trace:live.columns.dwell'),
        render: (r) => (
          <span className="font-medium tabular-nums text-neutral-800">
            {formatDurationSeconds(liveDwellSeconds(r.enteredAt, clockMs), locale)}
          </span>
        ),
      },
      {
        key: 'from',
        header: t('trace:live.columns.cameFrom'),
        render: (r) =>
          r.cameFromCameraName ? (
            <span className="inline-flex items-center gap-1 text-xs text-neutral-600">
              <MapPin size={12} className="shrink-0" />
              {r.cameFromCameraName}
            </span>
          ) : (
            <span className="text-neutral-400 text-xs">—</span>
          ),
      },
      {
        key: 'track',
        header: t('trace:live.columns.track'),
        render: (r) => (
          <span className="font-mono text-xs text-neutral-500" title={r.globalTrackId}>
            {r.globalTrackId}
          </span>
        ),
      },
      {
        key: 'actions',
        header: t('common:table.actions'),
        render: (r) => {
          if (!r.identityId || r.presenceKind === 'pending_recognition') {
            return <span className="text-neutral-400 text-xs">—</span>;
          }
          const params = new URLSearchParams({ identity: r.identityId, date: today });
          if (r.presenceKind === 'stranger') params.set('tab', 'stranger');
          return (
            <Link
              to={`${PATHS.trace}?${params.toString()}`}
              className="text-xs text-primary-700 hover:text-primary-900 font-medium"
              data-testid="live-journey-link"
            >
              {t('trace:live.columns.journey')}
            </Link>
          );
        },
      },
    ],
    [t, locale, dateFnsLocale, today, clockMs],
  );

  const updatedTime = dataUpdatedAt
    ? format(dataUpdatedAt, 'HH:mm:ss')
    : t('common:dash');

  return (
    <div>
      <div className="page-header flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-2">
          <Radio size={20} className="text-emerald-600 animate-pulse" />
          <h1 className="page-title">{t('trace:live.title')}</h1>
        </div>
        <div className="flex items-center gap-2 text-xs text-neutral-400">
          <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            {t('trace:live.realtimeBadge')}
          </span>
          <span>{t('trace:live.updated', { time: updatedTime })}</span>
        </div>
      </div>

      <div className="px-6 space-y-5">
        <p className="text-sm text-neutral-600 -mt-2">{t('trace:live.subtitle')}</p>

        <div className="flex gap-1 border-b border-neutral-200">
          <button
            type="button"
            className={cn(
              'px-4 py-2 text-sm font-medium border-b-2 transition-colors',
              tab === 'employee'
                ? 'border-primary-700 text-primary-700'
                : 'border-transparent text-neutral-500 hover:text-neutral-700',
            )}
            onClick={() => setTab('employee')}
            data-testid="live-tab-members"
          >
            {t('trace:live.tabs.members')}
          </button>
          <button
            type="button"
            className={cn(
              'px-4 py-2 text-sm font-medium border-b-2 transition-colors',
              tab === 'stranger'
                ? 'border-primary-700 text-primary-700'
                : 'border-transparent text-neutral-500 hover:text-neutral-700',
            )}
            onClick={() => setTab('stranger')}
            data-testid="live-tab-strangers"
          >
            {t('trace:live.tabs.strangers')}
          </button>
        </div>

        {summary && !isLoading ? (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="card p-3">
              <div className="flex items-center gap-2 text-xs text-neutral-500 mb-1">
                <Users size={14} />
                {t('trace:live.summary.present')}
              </div>
              <p className="text-2xl font-semibold tabular-nums">{summary.totalPresent}</p>
            </div>
            <div className="card p-3">
              <div className="flex items-center gap-2 text-xs text-neutral-500 mb-1">
                <Camera size={14} />
                {t('trace:live.summary.cameras')}
              </div>
              <p className="text-2xl font-semibold tabular-nums">{summary.cameraCount}</p>
            </div>
            <div className="card p-3">
              <div className="text-xs text-neutral-500 mb-1">{t('trace:live.summary.longestDwell')}</div>
              <p className="text-lg font-semibold tabular-nums">
                {formatDurationSeconds(summary.longestDwellSeconds, locale)}
              </p>
            </div>
            <div className="card p-3">
              <div className="text-xs text-neutral-500 mb-1">
                {tab === 'stranger'
                  ? t('trace:live.summary.strangerBreakdown')
                  : t('trace:live.summary.onSite')}
              </div>
              {tab === 'stranger' ? (
                <p className="text-sm font-medium text-neutral-800">
                  {t('trace:live.summary.strangerLine', {
                    strangers: summary.strangerCount,
                    pending: summary.pendingRecognitionCount,
                  })}
                </p>
              ) : (
                <p className="text-sm font-medium text-neutral-800">
                  {t('trace:live.summary.memberLine', { count: summary.memberCount })}
                </p>
              )}
            </div>
          </div>
        ) : null}

        {summary && summary.byCamera.length > 0 && !isLoading ? (
          <div className="flex flex-wrap gap-2">
            {summary.byCamera.map((c) => (
              <button
                key={c.cameraId}
                type="button"
                onClick={() => setCameraFilter(c.cameraId === cameraFilter ? '' : c.cameraId)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors',
                  cameraFilter === c.cameraId
                    ? 'border-primary-600 bg-primary-50 text-primary-800'
                    : 'border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300',
                )}
              >
                <Camera size={12} />
                {c.cameraName}
                <span className="tabular-nums text-neutral-400">({c.count})</span>
              </button>
            ))}
          </div>
        ) : null}

        <div className="card">
          <TableFilterBar>
            <FilterField label={t('trace:live.filters.camera')}>
              <select
                className="form-select"
                value={cameraFilter}
                onChange={(e) => setCameraFilter(e.target.value)}
              >
                <option value="">{t('trace:live.filters.allCameras')}</option>
                {cameras.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </FilterField>
            <FilterField label={t('trace:live.filters.search')} className="max-w-[16rem] flex-[2]">
              <input
                type="search"
                className="form-input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={
                  tab === 'employee'
                    ? t('trace:live.filters.searchPlaceholder')
                    : t('trace:live.filters.searchStrangerPlaceholder')
                }
                data-testid="live-search-input"
              />
            </FilterField>
          </TableFilterBar>

          {isLoading ? (
            <div className="flex justify-center py-16">
              <Spinner size="lg" />
            </div>
          ) : (
            <DataTable
              columns={columns}
              data={filtered}
              rowKey={(r) => r.id}
              emptyMessage={t('trace:live.empty')}
            />
          )}
        </div>
      </div>
    </div>
  );
}
