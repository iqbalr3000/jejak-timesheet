import { NoteLinks } from "./entry-note";
import { FieldError } from "./field-error";

export const NOTE_PLACEHOLDER = "What you did, links to the task or PR";

type Props = {
  id: string;
  label: string;
  note: string;
  onNote: (note: string) => void;
  error?: string;
};

export function NoteField({ id, label, note, onNote, error }: Props) {
  const errorId = `${id}-error`;

  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <textarea
        id={id}
        className="field field-note min-h-56!"
        placeholder={NOTE_PLACEHOLDER}
        value={note}
        onChange={(event) => onNote(event.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
      />
      <FieldError id={errorId} message={error && `The note wasn't saved: ${error}`} />
      <NoteLinks note={note} />
    </div>
  );
}
