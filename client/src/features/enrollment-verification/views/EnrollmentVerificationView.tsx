import type { FC } from 'react';
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import { FlaskConical } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { listEmployees } from '@/features/employees/services/employees-api';
import { Badge } from '@/components/ui/badge';
import { Spinner } from '@/components/ui/spinner';

import { runEnrollmentVerification } from '../services/enrollment-verification-api';
import type { EnrollmentVerificationResponse, VerifyImageRow } from '../types/enrollment-verification.types';

function scoreAsPercent(score: number, dash: string): string {
  if (!Number.isFinite(score)) return dash;
  const s = Math.abs(score) <= 1 ? score * 100 : score;
  return `${s.toFixed(1)}%`;
}

function ResultRow({
  row,
  employeeId,
  defaultThreshold,
}: {
  row: VerifyImageRow;
  employeeId: string;
  defaultThreshold: number;
}) {
  const { t } = useTranslation(['enrollment', 'common']);
  const dash = t('common:dash');

  if (!row.ok) {
    const errorMsg =
      row.error === 'NO_FACE'
        ? t('enrollment:errorNoFace')
        : row.error === 'UNREADABLE_IMAGE'
          ? t('enrollment:errorUnreadable')
          : row.error;
    return (
      <tr className="border-b border-neutral-100">
        <td className="py-2 pr-2 font-mono text-xs">{row.filename}</td>
        <td colSpan={4} className="py-2 text-sm text-danger-600">
          {errorMsg}
        </td>
      </tr>
    );
  }

  const threshold = row.matchThreshold ?? defaultThreshold;
  const thresholdPct = scoreAsPercent(threshold, dash);
  const sim = row.similarityScore;
  const isMatch = Boolean(row.isEmployeeMatch);
  const pipelineId = row.pipelineIdentifiedId;
  const pipelineBest = row.pipelineBestMatch;

  return (
    <tr className="border-b border-neutral-100 align-top">
      <td className="py-2 pr-2 font-mono text-xs break-all">{row.filename}</td>
      <td className="py-2 text-sm">{row.facesDetected ?? dash}</td>
      <td className="py-2 text-sm">{scoreAsPercent(row.bestFaceQuality ?? 0, dash)}</td>
      <td className="py-2 text-sm">
        <div className="flex items-center gap-2 flex-wrap">
          <Badge variant={isMatch ? 'active' : 'inactive'}>
            {isMatch ? t('common:status.yes') : t('common:status.no')}
          </Badge>
        </div>
        {!row.enrolledTemplatePresent && (
          <p className="text-xs text-amber-700 mt-1">{t('enrollment:noEnrollmentVector')}</p>
        )}
      </td>
      <td className="py-2 text-sm">
        {sim != null ? (
          <>
            <div>
              <strong className={isMatch ? 'text-green-700' : 'text-danger-600'}>
                {t('enrollment:similarityLine', {
                  score: scoreAsPercent(sim, dash),
                  threshold: thresholdPct,
                })}
              </strong>
            </div>
            <div className="text-xs text-neutral-500 mt-0.5">
              {row.similaritySource === 'enrolled_template'
                ? t('enrollment:similaritySourceTemplate')
                : row.similaritySource === 'qdrant_rank'
                  ? t('enrollment:similaritySourceRank')
                  : null}
            </div>
          </>
        ) : (
          <span className="text-neutral-500">{t('enrollment:similarityMissing')}</span>
        )}
      </td>
      <td className="py-2 text-sm">
        {pipelineId === employeeId ? (
          <span className="text-green-700">{t('enrollment:pipelineSameEmployee')}</span>
        ) : pipelineId ? (
          <span className="text-amber-800">
            {t('enrollment:pipelineOtherEmployee', {
              id: pipelineId,
              score: scoreAsPercent(pipelineBest?.score ?? 0, dash),
            })}
          </span>
        ) : (
          <span className="text-neutral-600">{t('enrollment:pipelineNoIdentification')}</span>
        )}
      </td>
    </tr>
  );
}

function EmployeePanel({ data }: { data: EnrollmentVerificationResponse }) {
  const { t, i18n } = useTranslation(['enrollment', 'common']);
  const e = data.employee;
  const locale = i18n.language === 'vi' ? 'vi-VN' : 'en-US';

  return (
    <div className="rounded-lg border border-neutral-200 bg-white p-4 mb-6">
      <h3 className="text-sm font-semibold text-primary-800 mb-3">{t('enrollment:employeeInfo')}</h3>
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
        <div>
          <dt className="text-neutral-500">{t('enrollment:employeeId')}</dt>
          <dd className="font-mono font-medium">{e.id}</dd>
        </div>
        <div>
          <dt className="text-neutral-500">{t('enrollment:fullName')}</dt>
          <dd className="font-medium">{e.fullName}</dd>
        </div>
        <div>
          <dt className="text-neutral-500">{t('enrollment:department')}</dt>
          <dd>{e.department ?? t('common:dash')}</dd>
        </div>
        <div>
          <dt className="text-neutral-500">{t('enrollment:position')}</dt>
          <dd>{e.position ?? t('common:dash')}</dd>
        </div>
        <div>
          <dt className="text-neutral-500">{t('enrollment:enrollmentStatus')}</dt>
          <dd>
            <Badge variant={e.enrollmentStatus}>{t(`common:status.${e.enrollmentStatus}`)}</Badge>
          </dd>
        </div>
        <div>
          <dt className="text-neutral-500">{t('enrollment:enrolledAt')}</dt>
          <dd>{e.enrolledAt ? new Date(e.enrolledAt).toLocaleString(locale) : t('common:dash')}</dd>
        </div>
      </dl>
    </div>
  );
}

export const EnrollmentVerificationView: FC = () => {
  const { t } = useTranslation(['enrollment', 'common']);
  const [searchParams] = useSearchParams();
  const [employeeId, setEmployeeId] = useState('');
  const [files, setFiles] = useState<FileList | null>(null);

  useEffect(() => {
    const fromUrl = searchParams.get('employeeId');
    if (fromUrl) setEmployeeId(fromUrl);
  }, [searchParams]);

  const { data: employees = [], isLoading } = useQuery({
    queryKey: ['employees'],
    queryFn: listEmployees,
  });

  const enrolled = useMemo(
    () => employees.filter((e) => e.enrollmentStatus === 'enrolled'),
    [employees],
  );

  const mutation = useMutation({
    mutationFn: () => {
      if (!employeeId || !files?.length) {
        return Promise.reject(new Error('missing'));
      }
      return runEnrollmentVerification(employeeId, files);
    },
  });

  const matchThreshold = mutation.data?.verification.matchThreshold ?? 0.65;

  return (
    <div className="p-6 max-w-5xl">
      <div className="page-header mb-6">
        <h1 className="page-title flex items-center gap-2">
          <FlaskConical size={22} className="text-primary-700" />
          {t('enrollment:title')}
        </h1>
        <p className="text-neutral-600 text-sm mt-1 max-w-3xl">{t('enrollment:subtitle')}</p>
      </div>

      <div className="card p-5 space-y-4 mb-6">
        <div>
          <label className="form-label">{t('enrollment:selectEmployee')}</label>
          {isLoading ? (
            <Spinner />
          ) : (
            <select
              className="form-input mt-1"
              value={employeeId}
              onChange={(ev) => setEmployeeId(ev.target.value)}
            >
              <option value="">{t('common:selectPlaceholder')}</option>
              {enrolled.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.id} — {e.fullName}
                </option>
              ))}
            </select>
          )}
          {enrolled.length === 0 && !isLoading && (
            <p className="text-xs text-amber-700 mt-2">{t('enrollment:noEnrolled')}</p>
          )}
        </div>
        <div>
          <label className="form-label">{t('enrollment:testImages')}</label>
          <input
            type="file"
            multiple
            accept="image/*"
            className="form-input mt-1"
            onChange={(ev) => setFiles(ev.target.files)}
          />
        </div>
        <button
          type="button"
          className="btn-primary"
          disabled={!employeeId || !files?.length || mutation.isPending}
          onClick={() => mutation.mutate()}
        >
          {mutation.isPending ? t('common:actions.running') : t('enrollment:runTest')}
        </button>
        {mutation.isError && (
          <p className="text-sm text-danger-600">
            {(mutation.error as Error)?.message ?? t('common:error.unknown')}
          </p>
        )}
      </div>

      {mutation.data && (
        <>
          <EmployeePanel data={mutation.data} />
          <p className="text-sm text-neutral-600 mb-3">
            {t('enrollment:thresholdNote', {
              threshold: scoreAsPercent(matchThreshold, t('common:dash')),
            })}
          </p>
          <div className="card overflow-x-auto">
            <h3 className="text-sm font-semibold text-primary-800 p-4 border-b border-neutral-100">
              {t('enrollment:resultsTitle')}
            </h3>
            <table className="w-full text-left text-sm p-4">
              <thead>
                <tr className="text-neutral-500 text-xs uppercase border-b border-neutral-200">
                  <th className="pb-2 pr-2">{t('enrollment:colFile')}</th>
                  <th className="pb-2 pr-2">{t('enrollment:colFaces')}</th>
                  <th className="pb-2 pr-2">{t('enrollment:colQuality')}</th>
                  <th className="pb-2 pr-2">{t('enrollment:colMatch')}</th>
                  <th className="pb-2 pr-2">{t('enrollment:colSimilarity')}</th>
                  <th className="pb-2">{t('enrollment:colPipeline')}</th>
                </tr>
              </thead>
              <tbody>
                {mutation.data.verification.images.map((row, idx) => (
                  <ResultRow
                    key={`${row.filename}-${idx}`}
                    row={row}
                    employeeId={mutation.data!.employee.id}
                    defaultThreshold={matchThreshold}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
