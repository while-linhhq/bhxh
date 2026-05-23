import type { FC } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { useTranslation } from 'react-i18next';
import { Modal } from '@/components/ui/modal';
import { Spinner } from '@/components/ui/spinner';
import { resolveStorageUrl } from '@/services/storage-url';
import { getAttendanceDetail } from '../services/attendance-api';

interface AttendanceDetailModalProps {
  recordId: string | null;
  onClose: () => void;
}

export const AttendanceDetailModal: FC<AttendanceDetailModalProps> = ({ recordId, onClose }) => {
  const { t } = useTranslation(['attendance', 'common']);
  const dash = t('common:dash');

  const { data, isLoading, isError } = useQuery({
    queryKey: ['attendance-detail', recordId],
    queryFn: () => getAttendanceDetail(recordId!),
    enabled: recordId !== null,
  });

  const enrolledSrc = resolveStorageUrl(data?.enrollmentThumbnailUrl);
  const detectedSrc = resolveStorageUrl(data?.detectedSnapshotUrl);

  return (
    <Modal
      isOpen={recordId !== null}
      onClose={onClose}
      title={t('attendance:detail.title')}
      size="lg"
    >
      {isLoading ? (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      ) : isError || !data ? (
        <p className="text-center text-red-600 py-6">{t('attendance:detail.loadError')}</p>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 text-sm">
            <div>
              <span className="text-neutral-500">{t('attendance:columns.fullName')}</span>
              <p className="font-medium">{data.record.employee.fullName}</p>
            </div>
            <div>
              <span className="text-neutral-500">{t('attendance:columns.department')}</span>
              <p>{data.record.employee.department ?? dash}</p>
            </div>
            <div>
              <span className="text-neutral-500">{t('common:table.date')}</span>
              <p>{format(new Date(data.record.workDate), 'dd/MM/yyyy')}</p>
            </div>
            <div>
              <span className="text-neutral-500">{t('attendance:detail.detectedCamera')}</span>
              <p>{data.detectedCameraName ?? dash}</p>
            </div>
          </div>

          <p className="text-sm text-neutral-600">{t('attendance:detail.compareHint')}</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <figure className="rounded-lg border border-neutral-200 overflow-hidden bg-neutral-50">
              <figcaption className="px-3 py-2 text-xs font-semibold text-neutral-600 border-b border-neutral-100">
                {t('attendance:detail.enrolledFace')}
              </figcaption>
              {enrolledSrc ? (
                <img src={enrolledSrc} alt="" className="w-full aspect-square object-cover" />
              ) : (
                <p className="p-8 text-center text-neutral-400 text-sm">{t('attendance:detail.noEnrolled')}</p>
              )}
            </figure>
            <figure className="rounded-lg border border-neutral-200 overflow-hidden bg-neutral-50">
              <figcaption className="px-3 py-2 text-xs font-semibold text-neutral-600 border-b border-neutral-100">
                {t('attendance:detail.detectedFace')}
              </figcaption>
              {detectedSrc ? (
                <img src={detectedSrc} alt="" className="w-full aspect-square object-cover" />
              ) : (
                <p className="p-8 text-center text-neutral-400 text-sm">{t('attendance:detail.noDetected')}</p>
              )}
            </figure>
          </div>

          {data.matchConfidence !== null && (
            <p className="text-sm">
              {t('attendance:detail.similarity')}:{' '}
              <strong>{(data.matchConfidence * 100).toFixed(1)}%</strong>
            </p>
          )}
        </div>
      )}
    </Modal>
  );
};
