import type { FC, ReactNode } from 'react';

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
  confirmLabel = 'Xác nhận',
  cancelLabel = 'Hủy',
  onConfirm,
  onCancel,
  isLoading = false,
  danger = false,
}) => (
  <Modal isOpen={isOpen} onClose={onCancel} title={title} size="sm">
    <p className="text-sm text-neutral-600 mb-6">{message}</p>
    <div className="flex gap-3">
      <button type="button" className="btn-secondary flex-1" onClick={onCancel} disabled={isLoading}>
        {cancelLabel}
      </button>
      <button
        type="button"
        className={danger ? 'btn-primary flex-1 justify-center bg-danger-600 hover:bg-danger-700' : 'btn-primary flex-1 justify-center'}
        onClick={onConfirm}
        disabled={isLoading}
      >
        {isLoading ? 'Đang xử lý…' : confirmLabel}
      </button>
    </div>
  </Modal>
);
