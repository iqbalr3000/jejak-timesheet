import { type KeyboardEvent, useEffect, useRef, useSyncExternalStore } from "react";

import { keepText, keptText, saveKeptText, subscribeToTexts } from "@/lib/unsaved-text";

import { FieldError } from "./field-error";
import { useToast } from "./toast";

type Props = {
  id: string;
  label: string;
  name: string;
  value: string;
  onSave: (value: string) => Promise<unknown>;
  onSaved: () => void;
  validate: (value: string) => string | undefined;
  placeholder?: string;
  isMultiline?: boolean;
  className: string;
};

export function SavedField({
  id,
  label,
  name,
  value,
  onSave,
  onSaved,
  validate,
  placeholder,
  isMultiline = false,
  className,
}: Props) {
  const kept = useSyncExternalStore(subscribeToTexts, () => keptText(id));
  const isTouched = useRef(false);
  const isOnScreen = useRef(true);
  const toast = useToast();
  const errorId = `${id}-error`;

  const type = (text: string) => {
    isTouched.current = true;
    keepText(id, text);
  };

  const save = async () => {
    const result = await saveKeptText(id, { saved: value, validate, save: onSave });

    if (result.outcome === "saved") {
      onSaved();
    }

    if (result.outcome === "failed" && !isOnScreen.current) {
      toast({
        message: `${name} wasn't saved. ${result.problem} Open the task again to see your text.`,
      });
    }
  };

  const latestSave = useRef(save);

  useEffect(() => {
    latestSave.current = save;
  });

  // Leaving by keyboard or the back button removes the field without a blur event.
  useEffect(() => {
    isOnScreen.current = true;

    return () => {
      isOnScreen.current = false;

      if (isTouched.current) {
        void latestSave.current();
      }
    };
  }, []);

  const saveOnEnter = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    const isShortcut = event.metaKey || event.ctrlKey;

    if (event.key === "Enter" && !event.nativeEvent.isComposing && (!isMultiline || isShortcut)) {
      event.preventDefault();
      event.currentTarget.blur();
    }
  };

  return (
    <div className="min-w-0">
      <textarea
        id={id}
        rows={isMultiline ? 2 : 1}
        className={`plain-field block field-sizing-content w-full resize-none ${className}`}
        aria-label={label}
        placeholder={placeholder}
        value={kept?.text ?? value}
        onChange={(event) =>
          type(isMultiline ? event.target.value : event.target.value.replace(/\n/g, " "))
        }
        onBlur={() => void save()}
        onKeyDown={saveOnEnter}
        aria-invalid={Boolean(kept?.problem)}
        aria-describedby={kept?.problem ? errorId : undefined}
      />
      <FieldError id={errorId} message={kept?.problem} />
    </div>
  );
}
