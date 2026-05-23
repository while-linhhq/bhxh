import type { FC } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { Spinner } from '@/components/ui/spinner';
import { resolveStorageUrl } from '@/services/storage-url';
import {
  deleteStrangerReference,
  getStrangerReferences,
} from '../services/strangers-api';
import type { Stranger, StrangerReference } from '../types/stranger.types';

interface FaceCompareModalProps {
  stranger: Stranger | null;
  workDate: string;
  onClose: () => void;
}

function formatScore(value: number | null): string {
  if (value === null) {
    return '—';
  }
  return value.toFixed(3);
}

function ReferenceCard({
  reference: item,
  strangerId,
  onDeleted,
}: {
  reference: StrangerReference;
  strangerId: string;
  onDeleted: () => void;
}) {
  const { t } = useTranslation('strangers');
  const bodySrc = resolveStorageUrl(item.bodySnapshotUrl);
  const faceSrc = resolveStorageUrl(item.faceSnapshotUrl);

  const deleteMutation = useMutation({
    mutationFn: () => deleteStrangerReference(strangerId, item.id),
    onSuccess: onDeleted,
  });

  return (
    <article
      className="relative flex flex-col rounded-lg border border-neutral-200 bg-neutral-50 overflow-hidden"
      data-testid={`stranger-ref-${item.id}`}
    >
      {bodySrc ? (
        <img
          src={bodySrc}
          alt={t('compareModal.bodyAlt')}
          className="w-full aspect-[3/4] object-contain bg-neutral-100"
        />
      ) : null}
      <div className="p-2 space-y-1 text-xs">
        {item.isBaseline ? (
          <span className="font-medium text-primary">{t('compareModal.baseline')}</span>
        ) : (
          <div className="grid grid-cols-3 gap-1 text-neutral-600">
            <span title={t('compareModal.scoreFace')}>
              F {formatScore(item.faceScore)}
            </span>
            <span title={t('compareModal.scoreBody')}>
              B {formatScore(item.bodyScore)}
            </span>
            <span className="font-medium text-neutral-800" title={t('compareModal.scoreAvg')}>
              Ø {formatScore(item.avgScore)}
            </span>
          </div>
        )}
        {faceSrc ? (
          <img
            src={faceSrc}
            alt={t('compareModal.faceAlt')}
            className="w-12 h-12 rounded object-cover border border-neutral-200"
          />
        ) : null}
      </div>
      {!item.isBaseline ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="absolute top-1 right-1 h-8 w-8 p-0 text-red-600 hover:bg-red-50"
          aria-label={t('compareModal.delete')}
          disabled={deleteMutation.isPending}
          onClick={() => deleteMutation.mutate()}
          data-testid="stranger-ref-delete"
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      ) : null}
    </article>
  );
}

export const FaceCompareModal: FC<FaceCompareModalProps> = ({ stranger, workDate, onClose }) => {
  const { t } = useTranslation('strangers');
  const queryClient = useQueryClient();

  const { data: references = [], isLoading, isError } = useQuery({
    queryKey: ['stranger-references', stranger?.id, workDate],
    queryFn: () => getStrangerReferences(stranger!.id, { date: workDate }),
    enabled: stranger !== null,
  });

  const invalidate = () => {
    if (stranger) {
      void queryClient.invalidateQueries({
        queryKey: ['stranger-references', stranger.id, workDate],
      });
      void queryClient.invalidateQueries({ queryKey: ['strangers-list'] });
    }
  };

  return (
    <Modal
      isOpen={stranger !== null}
      onClose={onClose}
      title={t('compareModal.title')}
      size="lg"
    >
      {stranger === null ? (
        <Spinner />
      ) : isLoading ? (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      ) : isError ? (
        <p className="text-center text-red-600 py-6">{t('compareModal.loadError')}</p>
      ) : references.length === 0 ? (
        <p className="text-center text-neutral-500 py-6">{t('compareModal.noImage')}</p>
      ) : (
        <div className="space-y-3">
          <p className="text-xs text-neutral-500 font-mono break-all">{stranger.id}</p>
          <p className="text-xs text-neutral-600">{t('compareModal.galleryHint')}</p>
          <p className="text-xs text-neutral-400">{t('compareModal.sortNewest')}</p>
          <div
            className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 max-h-[32rem] overflow-y-auto pr-1"
            data-testid="stranger-compare-gallery"
          >
            {references.map((reference) => (
              <ReferenceCard
                key={reference.id}
                reference={reference}
                strangerId={stranger.id}
                onDeleted={invalidate}
              />
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
};
