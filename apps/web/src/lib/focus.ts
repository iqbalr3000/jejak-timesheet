import { useEffect, useRef } from "react";

export function useFocusOnFirstError(errors: Record<string, string>) {
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (Object.keys(errors).length > 0) {
      form.current
        ?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid] input')
        ?.focus();
    }
  }, [errors]);

  return form;
}

// showModal() focuses the element with this attribute; React's autoFocus runs too early for it.
export function focusWhenDialogOpens(input: HTMLInputElement | null): void {
  input?.setAttribute("autofocus", "");
}
