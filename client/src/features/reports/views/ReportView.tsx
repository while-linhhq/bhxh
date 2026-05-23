import { useState } from 'react';
import { format, subDays } from 'date-fns';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';
import { FilterField, TableFilterBar } from '@/components/ui/table-filter-bar';
import { downloadReport } from '../services/reports-api';
import type { ReportFormat, ReportType } from '../types/report.types';

const REPORT_TYPES: ReportType[] = [
  'attendance',
  'presence',
  'journey',
  'strangers',
  'unconfirmed',
];

export function ReportView() {
  const { t } = useTranslation(['reports', 'common']);
  const today = format(new Date(), 'yyyy-MM-dd');
  const monthStart = format(subDays(new Date(), 30), 'yyyy-MM-dd');

  const [reportType, setReportType] = useState<ReportType>('attendance');
  const [exportFormat, setExportFormat] = useState<ReportFormat>('xlsx');
  const [from, setFrom] = useState(monthStart);
  const [to, setTo] = useState(today);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleExport = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const { blob, filename } = await downloadReport({
        type: reportType,
        from,
        to,
        format: exportFormat,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : t('reports:exportError'));
    } finally {
      setIsLoading(false);
    }
  };

  const includesKey = `reports:types.${reportType}.includes` as const;

  return (
    <div>
      <div className="page-header flex items-center gap-3">
        <FileSpreadsheet size={20} className="text-accent-500" />
        <h1 className="page-title">{t('reports:title')}</h1>
      </div>

      <div className="px-6 max-w-3xl">
        <div className="card overflow-hidden">
          <div className="px-5 py-4 border-b border-neutral-100">
            <h2 className="text-sm font-semibold text-neutral-800">
              {t('reports:selectType')}
            </h2>
            <p className="text-xs text-neutral-500 mt-1">{t('reports:selectTypeHint')}</p>
          </div>

          <div className="p-4 grid gap-2 sm:grid-cols-2">
            {REPORT_TYPES.map((type) => (
              <button
                key={type}
                type="button"
                role="radio"
                aria-checked={reportType === type}
                className={cn(
                  'text-left rounded-lg border px-4 py-3 transition-colors',
                  reportType === type
                    ? 'border-primary-600 bg-primary-50 ring-1 ring-primary-600'
                    : 'border-neutral-200 hover:border-neutral-300 hover:bg-neutral-50',
                )}
                onClick={() => setReportType(type)}
                data-testid={`report-type-${type}`}
              >
                <span className="block text-sm font-medium text-neutral-800">
                  {t(`reports:types.${type}.title`)}
                </span>
                <span className="block text-xs text-neutral-500 mt-0.5">
                  {t(`reports:types.${type}.description`)}
                </span>
              </button>
            ))}
          </div>

          <TableFilterBar className="border-t border-neutral-100">
            <FilterField label={t('reports:fromDate')}>
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="form-input"
                max={to}
              />
            </FilterField>
            <FilterField label={t('reports:toDate')}>
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="form-input"
                min={from}
                max={today}
              />
            </FilterField>
            <FilterField label={t('reports:formatLabel')}>
              <select
                className="form-select"
                value={exportFormat}
                onChange={(e) => setExportFormat(e.target.value as ReportFormat)}
              >
                <option value="xlsx">{t('reports:format.xlsx')}</option>
                <option value="pdf">{t('reports:format.pdf')}</option>
              </select>
            </FilterField>
          </TableFilterBar>

          <div className="px-5 pb-5 space-y-4">
            <div className="bg-neutral-50 border border-neutral-200 rounded-lg p-4 text-sm text-neutral-600">
              <p className="font-medium text-neutral-700 mb-2">
                {t('reports:includesTitle')}
              </p>
              <ul className="list-disc list-inside space-y-0.5 text-xs text-neutral-500">
                {(t(includesKey, { returnObjects: true }) as string[]).map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>

            {error && (
              <p className="text-sm text-red-600" role="alert">
                {error}
              </p>
            )}

            <button
              type="button"
              className="btn-accent w-full justify-center"
              disabled={isLoading || !from || !to}
              onClick={handleExport}
              data-testid="report-export-btn"
            >
              {exportFormat === 'pdf' ? <FileText size={16} /> : <Download size={16} />}
              {isLoading
                ? t('common:actions.exporting')
                : exportFormat === 'pdf'
                  ? t('reports:exportPdf')
                  : t('reports:exportExcel')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
