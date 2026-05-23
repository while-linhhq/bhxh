import { http } from '@/services/httpClient';
import type { ReportFormat, ReportType } from '../types/report.types';

export async function downloadReport(params: {
  type: ReportType;
  from: string;
  to: string;
  format: ReportFormat;
}): Promise<{ blob: Blob; filename: string }> {
  const response = await http.get('/api/reports/export', {
    params: {
      type: params.type,
      from: params.from,
      to: params.to,
      format: params.format,
    },
    responseType: 'blob',
  });

  const ext = params.format === 'pdf' ? 'pdf' : 'xlsx';
  const disposition = response.headers['content-disposition'] as string | undefined;
  const match = disposition?.match(/filename="?([^"]+)"?/);
  const filename = match?.[1] ?? `report_${params.type}_${params.from}_${params.to}.${ext}`;

  return { blob: response.data as Blob, filename };
}
