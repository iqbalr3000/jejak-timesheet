import { hasErrorCode, NoteNotSavedError } from "./api";
import { dropText, entryNoteId, reportProblem, unsavedEntryNotes } from "./unsaved-text";
import { validateNote } from "./validation";

type Send = (entryId: string, note: string) => Promise<unknown>;
type Save = { note: string; done: Promise<void> };

export type NoteSaver = {
  save: (entryId: string, note: string) => Promise<void>;
  retry: (typedEntryId: string | undefined) => void;
};

export function createNoteSaver(send: Send): NoteSaver {
  const sending = new Map<string, Save>();
  const waiting = new Map<string, Save>();

  const sendNow = (entryId: string, note: string): Promise<void> => {
    const run = async () => {
      try {
        await send(entryId, note);
        dropText(entryNoteId(entryId), note);
      } catch (error) {
        if (hasErrorCode(error, "not_found")) {
          dropText(entryNoteId(entryId));
        } else {
          reportProblem(entryNoteId(entryId), note, error);
        }

        throw error;
      } finally {
        sending.delete(entryId);
      }
    };
    const done = run();
    sending.set(entryId, { note, done });

    return done;
  };

  const save = (entryId: string, note: string): Promise<void> => {
    const current = sending.get(entryId);
    const next = waiting.get(entryId);
    const latest = next ?? current;

    if (latest?.note === note) {
      return latest.done;
    }

    const refusal = validateNote(note);

    if (refusal) {
      return Promise.reject(new NoteNotSavedError(refusal));
    }

    if (!current) {
      return sendNow(entryId, note);
    }

    if (next) {
      next.note = note;
      return next.done;
    }

    const queued: Save = {
      note,
      done: current.done
        .catch(() => undefined)
        .then(() => {
          waiting.delete(entryId);
          return sendNow(entryId, queued.note);
        }),
    };
    waiting.set(entryId, queued);

    return queued.done;
  };

  const retry = (typedEntryId: string | undefined) => {
    for (const { entryId, note, problem } of unsavedEntryNotes()) {
      const isBeingTyped = entryId === typedEntryId && !problem;

      if (!isBeingTyped && !validateNote(note)) {
        // The problem stays with the text, and the next round tries again.
        save(entryId, note).catch(() => undefined);
      }
    }
  };

  return { save, retry };
}
