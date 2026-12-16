import { AlertIcon } from "./icons";

export function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) {
    return null;
  }

  return (
    <p id={id} role="alert" className="mt-1 flex items-start gap-1.5 text-sm text-danger">
      <AlertIcon />
      <span>{message}</span>
    </p>
  );
}
