import { type KeyboardEvent, useEffect, useRef, useSyncExternalStore } from "react";

import {
  dropText,
  keepText,
  keptText,
  replaceSavedText,
  saveKeptText,
  subscribeToTexts,
} from "@/lib/unsaved-text";

import { FieldError } from "./field-error";
import { useToast } from "./toast";

type Props = {
  id: string;
  label: string;
  name: string;
  value: string;
  onSave: (value: string, expected: string) => Promise<unknown>;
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
  const field = useRef<HTMLTextAreaElement>(null);
  const isTouched = useRef(false);
  const isOnScreen = useRef(true);
  const toast = useToast();
  const errorId = `${id}-error`;

  const type = (text: string) => {
    isTouched.current = true;
    keepText(id, text, value);
  };

  const save = async () => {
    if (keptText(id)?.hasConflict) {
      return;
    }

    const result = await saveKeptText(id, {
      saved: value,
      validate,
      save: (text) => onSave(text, keptText(id)?.base ?? value),
    });

    if (result.outcome === "saved") {
      onSaved();
    }

    if (result.outcome === "failed" && !isOnScreen.current) {
      toast({
        message: `${name} wasn't saved. ${result.problem} Open the task again to see your text.`,
      });
    }
  };

  const replaceSaved = () => {
    field.current?.focus();
    replaceSavedText(id, value);
    void save();
  };

  const dropMine = () => {
    field.current?.focus();
    dropText(id);
  };

  const latestSave = useRef(save);

  useEffect(() => {
    latestSave.current = save;
  });

  // A save whose answer got lost can have worked. Its text is then not someone else's change.
  useEffect(() => {
    const isSaving = kept?.savingText !== undefined;

    if (isSaving || kept?.maybeSaved !== value || kept.base === value) {
      return;
    }

    replaceSavedText(id, value);

    if (kept.hasConflict || kept.text.trim() === value) {
      void latestSave.current();
    }
  }, [id, kept, value]);

  // Leaving by keyboard or the back button removes the field without a blur event. A text left
  // behind by a reload or a failed save is sent when the field comes back.
  useEffect(() => {
    isOnScreen.current = true;
    void latestSave.current();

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
        ref={field}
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
      <FieldError
        id={errorId}
        message={
          kept?.hasConflict ? `${kept.problem} Choose which text to keep below.` : kept?.problem
        }
      />
      {kept?.hasConflict && (
        <fieldset
          aria-label={`${name} was changed elsewhere`}
          className="mt-1 grid min-w-0 gap-2 rounded-lg border border-line p-3 text-sm"
        >
          <p className="text-muted">{value ? "It now says:" : "It is empty now."}</p>
          {value && (
            <p className="max-h-42.5 overflow-y-auto wrap-anywhere whitespace-pre-wrap">{value}</p>
          )}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn" onClick={replaceSaved}>
              Save mine instead
            </button>
            <button type="button" className="btn" onClick={dropMine}>
              Drop mine
            </button>
          </div>
        </fieldset>
      )}
    </div>
  );
}
