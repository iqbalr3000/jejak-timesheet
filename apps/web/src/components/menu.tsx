import {
  createContext,
  type KeyboardEvent,
  type ReactNode,
  type ToggleEvent,
  useContext,
  useId,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";

import { CheckIcon } from "./icons";

const MENU_WIDTH = 240;
const SCREEN_MARGIN = 8;
const GAP = 4;
const USABLE_BUTTON = "button:not(:disabled)";

const CloseMenuContext = createContext<() => void>(() => undefined);

type Props = {
  label: string;
  title?: string;
  trigger: ReactNode;
  className: string;
  width?: number;
  children: ReactNode;
};

function placeNextTo(menu: HTMLElement, trigger: DOMRect, width: number): void {
  const opensUp = trigger.bottom > window.innerHeight * 0.6;
  const rightmost = window.innerWidth - width - SCREEN_MARGIN;
  const space = opensUp ? trigger.top : window.innerHeight - trigger.bottom;

  menu.style.left = `${Math.max(SCREEN_MARGIN, Math.min(rightmost, trigger.left))}px`;
  menu.style.top = opensUp ? "auto" : `${trigger.bottom + GAP}px`;
  menu.style.bottom = opensUp ? `${window.innerHeight - trigger.top + GAP}px` : "auto";
  menu.style.maxHeight = `${space - GAP - SCREEN_MARGIN}px`;
}

export function Menu({ label, title, trigger, className, width = MENU_WIDTH, children }: Props) {
  const id = useId();
  const button = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  const prepare = (event: ToggleEvent<HTMLDivElement>) => {
    if (event.newState === "open" && button.current) {
      placeNextTo(event.currentTarget, button.current.getBoundingClientRect(), width);
      flushSync(() => setIsOpen(true));
    }
  };

  const settle = (event: ToggleEvent<HTMLDivElement>) => {
    if (event.newState === "open") {
      event.currentTarget.querySelector<HTMLElement>(USABLE_BUTTON)?.focus();
    } else {
      setIsOpen(false);
    }
  };

  const moveFocus = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];

    if (!step || event.target instanceof HTMLInputElement) {
      return;
    }

    event.preventDefault();
    const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>(USABLE_BUTTON)];
    const current = items.indexOf(document.activeElement as HTMLButtonElement);
    items.at((current + step) % items.length)?.focus();
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        popoverTarget={id}
        aria-label={label}
        title={title}
        className={className}
      >
        {trigger}
      </button>
      <div
        ref={menu}
        id={id}
        role="toolbar"
        aria-orientation="vertical"
        aria-label={label}
        popover="auto"
        onBeforeToggle={prepare}
        onToggle={settle}
        onKeyDown={moveFocus}
        style={{ width: `min(${width}px, calc(100vw - ${2 * SCREEN_MARGIN}px))` }}
        className="fixed inset-auto m-0 overflow-y-auto rounded-card border border-line bg-bg p-1.5 text-left text-base font-normal whitespace-normal text-ink shadow-xl"
      >
        {isOpen && (
          <CloseMenuContext value={() => menu.current?.hidePopover()}>{children}</CloseMenuContext>
        )}
      </div>
    </>
  );
}

export function useCloseMenu(): () => void {
  return useContext(CloseMenuContext);
}

type ItemProps = {
  onSelect: () => void;
  icon?: ReactNode;
  hint?: ReactNode;
  isChosen?: boolean;
  isDanger?: boolean;
  staysOpen?: boolean;
  children: ReactNode;
};

export function MenuItem({
  onSelect,
  icon,
  hint,
  isChosen,
  isDanger = false,
  staysOpen = false,
  children,
}: ItemProps) {
  const close = useCloseMenu();

  const select = () => {
    if (!staysOpen) {
      close();
    }

    onSelect();
  };

  return (
    <button
      type="button"
      onClick={select}
      aria-pressed={isChosen}
      className={`flex min-h-9 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2 text-left hover:bg-hover focus-visible:bg-hover pointer-coarse:min-h-11 ${isDanger ? "text-danger" : ""}`}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{children}</span>
      {hint && <span className="text-sm text-muted">{hint}</span>}
      {isChosen && <CheckIcon />}
    </button>
  );
}
