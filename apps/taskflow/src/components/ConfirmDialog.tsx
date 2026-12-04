import { AlertTriangle, Loader2, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import { Modal } from "./Modal";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  pending: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  pending,
  error,
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  function requestClose() {
    if (!pending) {
      onCancel();
    }
  }

  return (
    <Modal
      open={open}
      labelledBy="confirm-dialog-title"
      onClose={requestClose}
      className="modal--confirm"
    >
      <div className="confirm">
        <span className="confirm__icon" aria-hidden="true">
          <AlertTriangle size={20} />
        </span>
        <h2 id="confirm-dialog-title">{title}</h2>
        <p className="confirm__body">{description}</p>

        {error ? (
          <div className="banner banner--error" role="alert">
            <AlertTriangle size={15} aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        <div className="modal__actions">
          <button type="button" className="btn" onClick={onCancel} disabled={pending}>
            Keep task
          </button>
          <button
            type="button"
            className="btn btn--danger-solid"
            onClick={onConfirm}
            disabled={pending}
          >
            {pending ? (
              <Loader2 className="spin" size={15} aria-hidden="true" />
            ) : (
              <Trash2 size={15} aria-hidden="true" />
            )}
            {pending ? "Deleting…" : confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
