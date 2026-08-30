import Modal from './Modal';
import Button from './Button';

interface ConfirmModalProps {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  loading?: boolean;
  variant?: 'danger' | 'default';
  note?: string;
}

export default function ConfirmModal({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  loading = false,
  variant = 'default',
  note,
}: ConfirmModalProps) {
  return (
    <Modal open={open} onClose={onClose} title={title} size="sm">
      <p className="text-muted text-sm leading-relaxed">{message}</p>
      {note && (
        <p className="text-yellow-400/80 text-xs mt-3 leading-relaxed">{note}</p>
      )}
      <div className="flex justify-end gap-2 mt-6">
        <Button variant="outline" size="sm" onClick={onClose} disabled={loading}>
          {cancelLabel}
        </Button>
        <Button
          size="sm"
          onClick={onConfirm}
          loading={loading}
          className={variant === 'danger' ? 'bg-red-500 hover:bg-red-600 from-red-500 via-red-500 to-red-600' : ''}
        >
          {confirmLabel}
        </Button>
      </div>
    </Modal>
  );
}
