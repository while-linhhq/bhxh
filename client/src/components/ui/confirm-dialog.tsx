import type { FC, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Modal } from './modal';

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  isLoading?: boolean;
  danger?: boolean;
}

export const ConfirmDialog: FC<ConfirmDialogProps> = ({
  isOpen,
  title,
  message,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  isLoading = false,
  danger = false,
}) => {
  const { t } = useTranslation('common');

  return (
    <Modal isOpen={isOpen} onClose={onCancel} title={title} size="sm">
      <p className="text-sm text-neutral-600 mb-6">{message}</p>
      <div className="flex gap-3">
        <button type="button" className="btn-secondary flex-1" onClick={onCancel} disabled={isLoading}>
          {cancelLabel ?? t('actions.cancel')}
        </button>
        <button
          type="button"
          className={danger ? 'btn-primary flex-1 justify-center bg-danger-600 hover:bg-danger-700' : 'btn-primary flex-1 justify-center'}
          onClick={onConfirm}
          disabled={isLoading}
        >
          {isLoading ? t('actions.processing') : (confirmLabel ?? t('actions.confirm'))}
        </button>
      </div>
    </Modal>
  );
};
