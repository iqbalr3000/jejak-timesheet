import { createContext, type ReactNode, useCallback, useContext, useRef, useState } from "react";

const TOAST_MS = 5000;

type Toast = { message: string; undo?: () => void };
type ShowToast = (toast: Toast) => void;

const ToastContext = createContext<ShowToast | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const show = useCallback<ShowToast>((next) => {
    clearTimeout(timer.current);
    setToast(next);
    timer.current = setTimeout(() => setToast(null), TOAST_MS);
  }, []);

  const undo = () => {
    toast?.undo?.();
    setToast(null);
  };

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div aria-live="polite" className="print:hidden">
        {toast && (
          <div
            role="status"
            className="fixed bottom-20 left-1/2 z-30 flex max-w-[calc(100vw-32px)] -translate-x-1/2 items-center gap-3.5 rounded-card bg-ink px-4 py-2.5 text-bg shadow-lg"
          >
            <span>{toast.message}</span>
            {toast.undo && (
              <button
                type="button"
                onClick={undo}
                className="min-h-11 cursor-pointer font-bold underline"
              >
                Undo
              </button>
            )}
          </div>
        )}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ShowToast {
  const show = useContext(ToastContext);

  if (!show) {
    throw new Error("useToast must be used inside ToastProvider");
  }

  return show;
}
