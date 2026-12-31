import { NoteLinks } from "./entry-note";

export const NOTE_PLACEHOLDER = "What you did, links to the task or PR";

type Props = {
  id: string;
  label: string;
  note: string;
  onNote: (note: string) => void;
  error?: string;
};

export function NoteField({ id, label, note, onNote, error }: Props) {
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
      />
      <NoteLinks note={note} />
      {error && (
        <p role="alert" className="mt-1 text-sm text-danger">
          The note wasn't saved: {error}
        </p>
      )}
    </div>
  );
}
