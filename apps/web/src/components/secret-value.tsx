import { type ReactNode, useRef, useState } from "react";

type Props = {
  titleId: string;
  title: string;
  label: string;
  value: string;
  children: ReactNode;
  onDone: () => void;
};

type CopyState = "idle" | "copied" | "failed";

const copyMessages: Record<CopyState, string> = {
  idle: "",
  copied: "Copied.",
  failed: "Couldn't copy. The text is selected, so copy it with your keyboard.",
};

export function SecretValue({ titleId, title, label, value, children, onDone }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [copyState, setCopyState] = useState<CopyState>("idle");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopyState("copied");
    } catch {
      input.current?.select();
      setCopyState("failed");
    }
  };

  return (
    <div className="grid gap-4 p-6">
      <h2 id={titleId} className="text-xl">
        {title}
      </h2>
      <p className="wrap-anywhere">{children}</p>
      <div>
        <div className="flex gap-2">
          <input ref={input} className="field" readOnly aria-label={label} value={value} />
          <button type="button" className="btn btn-primary" onClick={() => void copy()}>
            Copy
          </button>
        </div>
        <p role="status" className="mt-1 min-h-5 text-sm text-muted">
          {copyMessages[copyState]}
        </p>
      </div>
      <div className="flex justify-end">
        <button type="button" className="btn" onClick={onDone}>
          Done
        </button>
      </div>
    </div>
  );
}
