import type { ReactNode } from "react";

import { AlertBox } from "./alert-box";
import { Modal } from "./modal";

type Props = {
  isOpen: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  pendingLabel: string;
  isPending: boolean;
  error?: string;
  onConfirm: () => void;
  onClose: () => void;
};

export function ConfirmDialog(props: Props) {
  return (
    <Modal titleId="confirm-title" isOpen={props.isOpen} onClose={props.onClose} closesOnBackdrop>
      <div className="grid gap-4 p-6">
        <h2 id="confirm-title" className="text-xl wrap-anywhere">
          {props.title}
        </h2>
        {props.error && <AlertBox>{props.error}</AlertBox>}
        <p>{props.children}</p>
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" className="btn" onClick={props.onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn border-danger text-danger"
            onClick={props.onConfirm}
            disabled={props.isPending}
          >
            {props.isPending ? props.pendingLabel : props.confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
