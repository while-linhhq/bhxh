import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { Search, ArrowRight } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { Spinner } from '@/components/ui/spinner';
import { getJourney } from '../services/trace-api';

export function TraceView() {
  const { t } = useTranslation(['trace', 'common']);
  const today = format(new Date(), 'yyyy-MM-dd');
  const [identityId, setIdentityId] = useState('');
  const [date, setDate] = useState(today);
  const [searched, setSearched] = useState<{ id: string; date: string } | null>(null);

  const { data: journey = [], isLoading } = useQuery({
    queryKey: ['journey', searched?.id, searched?.date],
    queryFn: () => getJourney(searched!.id, searched!.date),
    enabled: !!searched,
  });

  return (
    <div>
      <div className="page-header">
        <h1 className="page-title">{t('trace:journey.title')}</h1>
      </div>

      <div className="px-6">
        <div className="card p-5 mb-6">
          <div className="flex gap-3 items-end">
            <div className="flex-1">
              <label className="form-label">{t('trace:journey.identityLabel')}</label>
              <input
                value={identityId}
                onChange={(e) => setIdentityId(e.target.value)}
                className="form-input"
                placeholder={t('trace:journey.identityPlaceholder')}
              />
            </div>
            <div>
              <label className="form-label">{t('common:table.date')}</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="form-input" />
            </div>
            <button
              className="btn-primary"
              onClick={() => setSearched({ id: identityId.trim(), date })}
              disabled={!identityId.trim()}
            >
              <Search size={15} /> {t('trace:journey.search')}
            </button>
          </div>
        </div>

        {searched && (
          <div className="card p-5">
            <h3 className="mb-4">
              <Trans
                i18nKey="trace:journey.resultTitle"
                values={{ id: searched.id, date: searched.date }}
                components={{ strong: <strong /> }}
              />
            </h3>
            {isLoading ? (
              <div className="flex justify-center py-10">
                <Spinner />
              </div>
            ) : journey.length === 0 ? (
              <p className="text-neutral-400 text-center py-10">{t('trace:journey.empty')}</p>
            ) : (
              <ol className="relative border-l-2 border-primary-200 pl-6 space-y-5">
                {journey.map((visit) => (
                  <li key={visit.id} className="relative">
                    <span className="absolute -left-[29px] w-4 h-4 rounded-full bg-primary-700 border-2 border-white flex-shrink-0" />
                    <div className="card p-4">
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-semibold text-primary-700">{visit.cameraId}</span>
                        <span className="text-xs text-neutral-400">
                          {format(new Date(visit.enteredAt), 'HH:mm:ss')}
                          {visit.exitedAt && ` → ${format(new Date(visit.exitedAt), 'HH:mm:ss')}`}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-neutral-500">
                        {visit.cameFromCamera && (
                          <>
                            <span className="text-neutral-400">{visit.cameFromCamera}</span>{' '}
                            <ArrowRight size={12} />
                          </>
                        )}
                        <span className="font-medium text-neutral-700">{visit.cameraId}</span>
                        {visit.nextCamera && (
                          <>
                            <ArrowRight size={12} />{' '}
                            <span className="text-neutral-400">{visit.nextCamera}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
