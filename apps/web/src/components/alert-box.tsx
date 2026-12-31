import type { ReactNode } from "react";

export function AlertBox({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
      {children}
    </p>
  );
}
