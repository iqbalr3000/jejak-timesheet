import { type ReactNode, useEffect, useRef } from "react";

type Props = {
  titleId: string;
  isOpen: boolean;
  onClose: () => void;
  isWide?: boolean;
  children: ReactNode;
};

export function Modal({ titleId, isOpen, onClose, isWide = false, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const width = isWide ? "w-[min(720px,calc(100vw-32px))]" : "w-[min(560px,calc(100vw-32px))]";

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
      className={`m-auto rounded-xl border border-line bg-bg p-0 text-ink shadow-2xl ${width}`}
    >
      {isOpen && children}
    </dialog>
  );
}
