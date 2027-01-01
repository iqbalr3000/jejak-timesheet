import {
  createContext,
  type FocusEvent,
  type KeyboardEvent,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

const RECHECK_MS = 1000;
const TOAST_MS = 5000;
const TOAST_WITH_ACTIONS_MS = 9000;

type ToastAction = { label: string; run: () => void };
type Toast = { message: string; undo?: () => void; action?: ToastAction };
type ShowToast = (toast: Toast) => void;

const ToastContext = createContext<ShowToast | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const box = useRef<HTMLDivElement>(null);
  const cameFrom = useRef<HTMLElement | null>(null);

  const show = useCallback<ShowToast>((next) => {
    const hideUnlessInUse = () => {
      if (box.current?.matches(":hover, :focus-within")) {
        timer.current = setTimeout(hideUnlessInUse, RECHECK_MS);
      } else {
        setToast(null);
      }
    };

    if (!box.current?.contains(document.activeElement)) {
      cameFrom.current = null;
    }

    clearTimeout(timer.current);
    setToast(next);
    timer.current = setTimeout(
      hideUnlessInUse,
      next.undo || next.action ? TOAST_WITH_ACTIONS_MS : TOAST_MS,
    );
  }, []);

  useEffect(() => {
    const goToActions = (event: globalThis.KeyboardEvent) => {
      const button = box.current?.querySelector("button");
      // An open dialog makes everything outside it unreachable, this message included.
      const isBlocked = document.querySelector("dialog:modal") !== null;

      if (event.key !== "F6" || !button || isBlocked) {
        return;
      }

      event.preventDefault();

      if (!box.current?.contains(document.activeElement)) {
        cameFrom.current =
          document.activeElement instanceof HTMLElement ? document.activeElement : null;
        button.focus();
      }
    };

    document.addEventListener("keydown", goToActions);
    return () => document.removeEventListener("keydown", goToActions);
  }, []);

  const undo = toast?.undo && { label: "Undo", run: toast.undo };
  const actions = [toast?.action, undo].filter((action) => action !== undefined);

  const goBack = () => {
    cameFrom.current?.focus();
    cameFrom.current = null;
  };

  const runAction = (action: ToastAction) => {
    setToast(null);
    goBack();
    action.run();
  };

  const leaveOnEscape = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Escape" && cameFrom.current) {
      event.preventDefault();
      goBack();
    }
  };

  const forgetWhenLeft = (event: FocusEvent<HTMLButtonElement>) => {
    // Switching to another window blurs the button too, but the focus comes back to it.
    if (document.hasFocus() && !box.current?.contains(event.relatedTarget)) {
      cameFrom.current = null;
    }
  };

  return (
    <ToastContext.Provider value={show}>
      {children}
      <div aria-live="polite" className="print:hidden">
        {toast && (
          <div
            ref={box}
            role="status"
            className="fixed bottom-20 left-1/2 z-30 flex w-max max-w-[calc(100vw-32px)] -translate-x-1/2 items-center gap-3.5 rounded-card bg-ink px-4 py-2.5 text-bg shadow-lg"
          >
            <span className="min-w-0 wrap-anywhere">{toast.message}</span>
            {actions.map((action) => (
              <button
                key={action.label}
                type="button"
                onClick={() => runAction(action)}
                onKeyDown={leaveOnEscape}
                onBlur={forgetWhenLeft}
                className="min-h-11 flex-none cursor-pointer font-bold underline"
              >
                {action.label}
              </button>
            ))}
            {actions.length > 0 && (
              <kbd className="flex-none font-sans text-sm opacity-70 pointer-coarse:hidden">
                <span className="sr-only">Reach the buttons with </span>F6
              </kbd>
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
