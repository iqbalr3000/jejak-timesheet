import { createContext, type ReactNode, useCallback, useContext, useRef, useState } from "react";

const TOAST_MS = 5000;
const TOAST_WITH_ACTIONS_MS = 9000;

type ToastAction = { label: string; run: () => void };
type Toast = { message: string; undo?: () => void; action?: ToastAction };
type ShowToast = (toast: Toast) => void;

const ToastContext = createContext<ShowToast | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const show = useCallback<ShowToast>((next) => {
    const duration = next.undo || next.action ? TOAST_WITH_ACTIONS_MS : TOAST_MS;

    clearTimeout(timer.current);
    setToast(next);
    timer.current = setTimeout(() => setToast(null), duration);
  }, []);

  const undo = toast?.undo && { label: "Undo", run: toast.undo };
  const actions = [toast?.action, undo].filter((action) => action !== undefined);

  const runAction = (action: ToastAction) => {
    setToast(null);
    action.run();
  };

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div aria-live="polite" className="print:hidden">
        {toast && (
          <div
            role="status"
            className="fixed bottom-20 left-1/2 z-30 flex w-max max-w-[calc(100vw-32px)] -translate-x-1/2 items-center gap-3.5 rounded-card bg-ink px-4 py-2.5 text-bg shadow-lg"
          >
            <span className="min-w-0 wrap-anywhere">{toast.message}</span>
            {actions.map((action) => (
              <button
                key={action.label}
                type="button"
                onClick={() => runAction(action)}
                className="min-h-11 flex-none cursor-pointer font-bold underline"
              >
                {action.label}
              </button>
            ))}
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
