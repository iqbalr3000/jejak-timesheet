import { type ReactNode, useEffect, useRef } from "react";

type Props = { titleId: string; isOpen: boolean; onClose: () => void; children: ReactNode };

export function Modal({ titleId, isOpen, onClose, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (isOpen) {
      dialog.current?.showModal();
    } else {
      dialog.current?.close();
    }
  }, [isOpen]);

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby={titleId}
      className="m-auto w-[min(540px,calc(100vw-32px))] rounded-[14px] border border-line bg-bg p-0 text-ink"
    >
      {isOpen && children}
    </dialog>
  );
}
