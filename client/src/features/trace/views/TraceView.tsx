import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { ArrowRight, MapPin, Search, Timer } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { DataTable, type Column } from '@/components/ui/data-table';
import { Spinner } from '@/components/ui/spinner';
import { FilterField, TableFilterBar } from '@/components/ui/table-filter-bar';
import { resolveStorageUrl } from '@/services/storage-url';
import { formatDurationSeconds } from '@/utils/format-duration';
import { getJourney } from '../services/trace-api';
import type { JourneyVisit } from '../types/trace.types';

type TraceTab = 'recognized' | 'stranger';

export function TraceView() {
  const { t, i18n } = useTranslation(['trace', 'common']);
  const locale = i18n.language;
  const today = format(new Date(), 'yyyy-MM-dd');
  const [searchParams, setSearchParams] = useSearchParams();

  const tab: TraceTab = searchParams.get('tab') === 'stranger' ? 'stranger' : 'recognized';
  const prefilledId = searchParams.get('identity') ?? '';
  const prefilledDate = searchParams.get('date') ?? today;
  const [identityId, setIdentityId] = useState(prefilledId);
  const [date, setDate] = useState(prefilledDate);
  const [searched, setSearched] = useState<{ id: string; date: string; tab: TraceTab } | null>(
    prefilledId.trim()
      ? { id: prefilledId.trim(), date: prefilledDate, tab }
      : null,
  );

  const identityType = searched?.tab === 'stranger' ? 'stranger' : 'employee';

  const selectTab = (next: TraceTab) => {
    const nextParams = new URLSearchParams(searchParams);
    if (next === 'stranger') nextParams.set('tab', 'stranger');
    else nextParams.delete('tab');
    setSearchParams(nextParams, { replace: true });
    setSearched(null);
    setIdentityId('');
  };

  const { data: result, isLoading } = useQuery({
    queryKey: ['journey', searched?.id, searched?.date, searched?.tab],
    queryFn: () => getJourney(searched!.id, searched!.date, identityType),
    enabled: !!searched,
  });

  const journey = result?.journey ?? [];
  const summary = result?.summary;

  const columns: Column<JourneyVisit>[] = useMemo(
    () => [
      {
        key: 'step',
        header: t('trace:journey.columns.step'),
        width: '48px',
        render: (r) => <span className="tabular-nums text-neutral-500">{r.stepIndex}</span>,
      },
      {
        key: 'camera',
        header: t('trace:journey.columns.location'),
        render: (r) => (
          <span className="font-medium text-primary-800">{r.cameraName ?? r.cameraId ?? '—'}</span>
        ),
      },
      {
        key: 'movement',
        header: t('trace:journey.columns.movement'),
        render: (r) => {
          if (r.movementLabel) {
            return (
              <span className="inline-flex items-center gap-1 text-sm text-neutral-700">
                <ArrowRight size={14} className="shrink-0 text-neutral-400" />
                {r.movementLabel}
              </span>
            );
          }
          if (r.cameFromCameraName) {
            return (
              <span className="text-xs text-neutral-600">
                {t('trace:journey.from')}{' '}
                <span className="font-medium">{r.cameFromCameraName}</span>
              </span>
            );
          }
          return <span className="text-neutral-400 text-xs">—</span>;
        },
      },
      {
        key: 'next',
        header: t('trace:journey.columns.next'),
        render: (r) =>
          r.nextCameraName ? (
            <span className="text-sm text-neutral-600">{r.nextCameraName}</span>
          ) : (
            <span className="text-neutral-400 text-xs">—</span>
          ),
      },
      {
        key: 'entered',
        header: t('trace:journey.columns.entered'),
        render: (r) => format(new Date(r.enteredAt), 'HH:mm:ss'),
      },
      {
        key: 'exited',
        header: t('trace:journey.columns.exited'),
        render: (r) =>
          r.exitedAt ? (
            format(new Date(r.exitedAt), 'HH:mm:ss')
          ) : (
            <Badge variant="pending">{t('trace:journey.stillPresent')}</Badge>
          ),
      },
      {
        key: 'duration',
        header: t('trace:journey.columns.duration'),
        render: (r) => (
          <span className="tabular-nums font-medium">
            {formatDurationSeconds(r.durationSeconds, locale)}
          </span>
        ),
      },
      {
        key: 'track',
        header: t('trace:journey.columns.track'),
        render: (r) => (
          <span className="font-mono text-xs text-neutral-500" title={r.globalTrackId}>
            {r.globalTrackId.slice(0, 12)}…
          </span>
        ),
      },
      {
        key: 'snapshot',
        header: t('trace:journey.columns.snapshot'),
        render: (r) => {
          const src = resolveStorageUrl(r.snapshotUrl);
          return src ? (
            <img src={src} alt="" className="w-10 h-10 rounded object-cover border border-neutral-200" />
          ) : (
            <span className="text-neutral-400 text-xs">—</span>
          );
        },
      },
    ],
    [t, locale],
  );

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">{t('trace:journey.title')}</h1>
      </div>

      <div className="px-6">
        <div className="flex gap-1 mb-5 border-b border-neutral-200">
          <button
            type="button"
            className={cn(
              'px-4 py-2 text-sm font-medium border-b-2 transition-colors',
              tab === 'recognized'
                ? 'border-primary-700 text-primary-700'
                : 'border-transparent text-neutral-500 hover:text-neutral-700',
            )}
            onClick={() => selectTab('recognized')}
          >
            {t('trace:journey.tabs.recognized')}
          </button>
          <button
            type="button"
            className={cn(
              'px-4 py-2 text-sm font-medium border-b-2 transition-colors',
              tab === 'stranger'
                ? 'border-primary-700 text-primary-700'
                : 'border-transparent text-neutral-500 hover:text-neutral-700',
            )}
            onClick={() => selectTab('stranger')}
          >
            {t('trace:journey.tabs.stranger')}
          </button>
        </div>

        <div className="card p-5 mb-6">
          <TableFilterBar className="!px-0 !py-0 !border-0 !bg-transparent mb-4">
            <FilterField
              label={
                tab === 'recognized'
                  ? t('trace:journey.identityLabel')
                  : t('trace:journey.strangerIdLabel')
              }
              className="max-w-md flex-[2]"
            >
              <input
                value={identityId}
                onChange={(e) => setIdentityId(e.target.value)}
                className="form-input font-mono text-sm"
                placeholder={
                  tab === 'recognized'
                    ? t('trace:journey.identityPlaceholder')
                    : t('trace:journey.strangerIdPlaceholder')
                }
                data-testid="journey-identity-input"
              />
            </FilterField>
            <FilterField label={t('common:table.date')}>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="form-input"
              />
            </FilterField>
            <div className="flex items-end pb-0.5">
              <button
                type="button"
                className="btn-primary"
                onClick={() => setSearched({ id: identityId.trim(), date, tab })}
                disabled={!identityId.trim()}
                data-testid="journey-search-btn"
              >
                <Search size={15} /> {t('trace:journey.search')}
              </button>
            </div>
          </TableFilterBar>
          <p className="text-xs text-neutral-500">{t('trace:journey.searchHint')}</p>
        </div>

        {searched && (
          <div className="space-y-4">
            <div className="card p-5">
              <h3 className="text-base font-semibold text-neutral-800 mb-1">
                {result?.subjectLabel ? (
                  <span>{result.subjectLabel}</span>
                ) : (
                  <Trans
                    i18nKey="trace:journey.resultTitle"
                    values={{ id: searched.id, date: searched.date }}
                    components={{ strong: <strong className="font-mono text-sm" /> }}
                  />
                )}
              </h3>
              <p className="text-xs font-mono text-neutral-500 mb-4">{searched.id}</p>

              {isLoading ? (
                <div className="flex justify-center py-10">
                  <Spinner />
                </div>
              ) : journey.length === 0 ? (
                <p className="text-neutral-400 text-center py-10">{t('trace:journey.empty')}</p>
              ) : (
                <>
                  {summary ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-5">
                      <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3">
                        <div className="flex items-center gap-2 text-xs text-neutral-500 mb-1">
                          <MapPin size={14} />
                          {t('trace:journey.summary.route')}
                        </div>
                        <p className="text-sm font-medium text-neutral-800 leading-snug">
                          {summary.routePath ?? '—'}
                        </p>
                      </div>
                      <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3">
                        <div className="text-xs text-neutral-500 mb-1">
                          {t('trace:journey.summary.stops')}
                        </div>
                        <p className="text-lg font-semibold tabular-nums">{summary.totalSteps}</p>
                      </div>
                      <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3">
                        <div className="flex items-center gap-2 text-xs text-neutral-500 mb-1">
                          <Timer size={14} />
                          {t('trace:journey.summary.totalDuration')}
                        </div>
                        <p className="text-lg font-semibold tabular-nums">
                          {formatDurationSeconds(summary.totalDurationSeconds, locale)}
                        </p>
                      </div>
                      <div className="rounded-lg border border-neutral-200 bg-neutral-50 p-3">
                        <div className="text-xs text-neutral-500 mb-1">
                          {t('trace:journey.summary.endpoints')}
                        </div>
                        <p className="text-sm font-medium text-neutral-800">
                          {summary.firstCameraName ?? '—'}
                          {summary.lastCameraName &&
                          summary.lastCameraName !== summary.firstCameraName ? (
                            <>
                              {' '}
                              <ArrowRight size={12} className="inline" /> {summary.lastCameraName}
                            </>
                          ) : null}
                        </p>
                        {summary.ongoingSteps > 0 ? (
                          <p className="text-xs text-amber-700 mt-1">
                            {t('trace:journey.summary.ongoing', { count: summary.ongoingSteps })}
                          </p>
                        ) : null}
                      </div>
                    </div>
                  ) : null}

                  <DataTable
                    columns={columns}
                    data={journey}
                    rowKey={(r) => r.id}
                    emptyMessage={t('trace:journey.empty')}
                  />

                  <details className="mt-6 group">
                    <summary className="cursor-pointer text-sm font-medium text-primary-700 hover:text-primary-900">
                      {t('trace:journey.timelineToggle')}
                    </summary>
                    <ol className="relative border-l-2 border-primary-200 pl-6 space-y-4 mt-4">
                      {journey.map((visit) => (
                        <li key={visit.id} className="relative">
                          <span className="absolute -left-[29px] w-4 h-4 rounded-full bg-primary-700 border-2 border-white" />
                          <div className="card p-4">
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                              <span className="font-semibold text-primary-700">
                                {visit.stepIndex}. {visit.cameraName ?? visit.cameraId}
                              </span>
                              <Badge variant={visit.isOngoing ? 'pending' : 'enrolled'}>
                                {formatDurationSeconds(visit.durationSeconds, locale)}
                              </Badge>
                            </div>
                            {visit.movementLabel ? (
                              <p className="text-sm text-neutral-600 mb-1">{visit.movementLabel}</p>
                            ) : null}
                            <p className="text-xs text-neutral-500">
                              {format(new Date(visit.enteredAt), 'HH:mm:ss')}
                              {visit.exitedAt
                                ? ` → ${format(new Date(visit.exitedAt), 'HH:mm:ss')}`
                                : ` · ${t('trace:journey.stillPresent')}`}
                            </p>
                          </div>
                        </li>
                      ))}
                    </ol>
                  </details>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
