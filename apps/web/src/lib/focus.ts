// showModal() focuses the element with this attribute; React's autoFocus runs too early for it.
export function focusWhenDialogOpens(input: HTMLInputElement | null): void {
  input?.setAttribute("autofocus", "");
}
