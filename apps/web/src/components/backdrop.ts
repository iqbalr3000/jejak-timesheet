import { type RefObject, useEffect } from "react";

export function useCloseOnBackdrop(
  dialog: RefObject<HTMLDialogElement | null>,
  isEnabled = true,
): void {
  useEffect(() => {
    const element = dialog.current;

    if (!element || !isEnabled) {
      return;
    }

    let startedOnBackdrop = false;

    const press = (event: PointerEvent) => {
      const hasOpenMenu = element.querySelector(":popover-open") !== null;
      startedOnBackdrop = event.target === element && !hasOpenMenu;
    };

    // Not on pointerdown: the page would be exposed before the finger lifts and take the tap.
    const release = (event: MouseEvent) => {
      if (startedOnBackdrop && event.target === element) {
        element.close();
      }
    };

    element.addEventListener("pointerdown", press);
    element.addEventListener("click", release);

    return () => {
      element.removeEventListener("pointerdown", press);
      element.removeEventListener("click", release);
    };
  }, [dialog, isEnabled]);
}
