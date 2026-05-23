import type { FC } from 'react';
import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { UserCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Modal } from '@/components/ui/modal';
import { Spinner } from '@/components/ui/spinner';
import { listEmployees } from '@/features/employees/services/employees-api';
import { resolveStorageUrl } from '@/services/storage-url';
import { confirmStrangerAsEmployee } from '../services/strangers-api';
import type { Stranger } from '../types/stranger.types';

export interface StrangerConfirmModalProps {
  stranger: Stranger | null;
  onClose: () => void;
}

export const StrangerConfirmModal: FC<StrangerConfirmModalProps> = ({ stranger, onClose }) => {
  const { t } = useTranslation(['strangers', 'common']);
  const qc = useQueryClient();
  const [employeeId, setEmployeeId] = useState('');

  const { data: employees = [], isLoading: loadingEmployees } = useQuery({
    queryKey: ['employees-list'],
    queryFn: listEmployees,
    enabled: !!stranger,
    staleTime: 60_000,
  });

  const activeEmployees = useMemo(
    () => employees.filter((e) => e.isActive).sort((a, b) => a.fullName.localeCompare(b.fullName)),
    [employees],
  );

  const previewSrc = stranger
    ? resolveStorageUrl(stranger.snapshotUrl ?? stranger.bodySnapshotUrl)
    : null;

  const confirmMutation = useMutation({
    mutationFn: () => confirmStrangerAsEmployee(stranger!.id, employeeId),
    onSuccess: (data) => {
      toast.success(
        t('strangers:confirmModal.toastSuccess', {
          count: data.visitsMigrated,
          embeddings: data.embeddingsAdded,
        }),
      );
      qc.invalidateQueries({ queryKey: ['strangers-list'] });
      qc.invalidateQueries({ queryKey: ['trace-unconfirmed'] });
      qc.invalidateQueries({ queryKey: ['employees-list'] });
      qc.invalidateQueries({ queryKey: ['attendance'] });
      qc.invalidateQueries({ queryKey: ['trace'] });
      onClose();
    },
    onError: (err: Error) => toast.error(t('common:error.generic', { message: err.message })),
  });

  const handleClose = () => {
    if (!confirmMutation.isPending) {
      setEmployeeId('');
      onClose();
    }
  };

  return (
    <Modal
      isOpen={!!stranger}
      onClose={handleClose}
      title={t('strangers:confirmModal.title')}
      size="md"
    >
      {stranger ? (
        <div className="space-y-4" data-testid="stranger-confirm-modal">
          <p className="text-sm text-neutral-600">{t('strangers:confirmModal.description')}</p>

          <div className="flex gap-4 items-start">
            {previewSrc ? (
              <img
                src={previewSrc}
                alt=""
                className="w-20 h-20 rounded-lg object-cover border border-neutral-200 shrink-0"
              />
            ) : null}
            <div className="text-xs text-neutral-500 font-mono break-all min-w-0">
              {stranger.id}
            </div>
          </div>

          <div>
            <label htmlFor="confirm-employee" className="form-label">
              {t('strangers:confirmModal.employeeLabel')}
            </label>
            {loadingEmployees ? (
              <div className="flex justify-center py-4">
                <Spinner />
              </div>
            ) : (
              <select
                id="confirm-employee"
                className="form-select w-full"
                value={employeeId}
                onChange={(e) => setEmployeeId(e.target.value)}
                data-testid="stranger-confirm-employee-select"
              >
                <option value="">{t('strangers:confirmModal.employeePlaceholder')}</option>
                {activeEmployees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.fullName}
                    {emp.department ? ` — ${emp.department}` : ''}
                  </option>
                ))}
              </select>
            )}
          </div>

          <p className="text-xs text-neutral-500">{t('strangers:confirmModal.hint')}</p>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={handleClose} disabled={confirmMutation.isPending}>
              {t('common:actions.cancel')}
            </Button>
            <Button
              type="button"
              disabled={!employeeId || confirmMutation.isPending}
              onClick={() => confirmMutation.mutate()}
              data-testid="stranger-confirm-submit"
            >
              <UserCheck size={16} className="mr-1.5" />
              {confirmMutation.isPending
                ? t('strangers:confirmModal.submitting')
                : t('strangers:confirmModal.submit')}
            </Button>
          </div>
        </div>
      ) : null}
    </Modal>
  );
};
