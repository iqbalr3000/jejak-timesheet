import { type ReactNode, useEffect, useRef } from "react";

import { useCloseOnBackdrop } from "./backdrop";

type Props = {
  titleId: string;
  isOpen: boolean;
  onClose: () => void;
  isWide?: boolean;
  fillsPhone?: boolean;
  closesOnBackdrop?: boolean;
  children: ReactNode;
};

export function Modal({
  titleId,
  isOpen,
  onClose,
  isWide = false,
  fillsPhone = false,
  closesOnBackdrop = false,
  children,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const width = isWide ? "w-[min(720px,calc(100vw-32px))]" : "w-[min(560px,calc(100vw-32px))]";
  const onPhone = fillsPhone
    ? "max-desk:m-0 max-desk:h-dvh max-desk:max-h-none max-desk:w-screen max-desk:max-w-none max-desk:rounded-none max-desk:border-0"
    : "";

  useEffect(() => {
    if (isOpen) {
      dialog.current?.showModal();
    } else {
      dialog.current?.close();
    }
  }, [isOpen]);

  useCloseOnBackdrop(dialog, closesOnBackdrop);

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby={titleId}
      className={`m-auto rounded-xl border border-line bg-bg p-0 text-ink shadow-2xl ${width} ${onPhone}`}
    >
      {isOpen && children}
    </dialog>
  );
}
