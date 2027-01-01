import { formatDuration, minutesBetween } from "@jejak/shared/time";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { errorMessage, hasErrorCode, NoteNotSavedError } from "@/lib/api";
import { useDebounced } from "@/lib/hooks";
import { createNoteSaver } from "@/lib/note-saver";
import { followRunningEntry, noteLeftBehind, noteToSave, type RunningNote } from "@/lib/note-sync";
import { usePatchEntry, useRunningTimer, useStopTimer } from "@/lib/queries";
import {
  dropText,
  entryNoteId,
  keepText,
  keptText,
  subscribeToTexts,
  unsavedEntryNotes,
  unsavedText,
} from "@/lib/unsaved-text";
import { validateNote } from "@/lib/validation";

import { useAnnounceStop } from "./announce-stop";
import { useToast } from "./toast";

const NOTE_SAVE_DEBOUNCE_MS = 500;
const NOTE_RETRY_MS = 15_000;

type RunningEntryControls = {
  note: string;
  setNote: (note: string) => void;
  saveNote: () => Promise<void>;
  noteError: string | undefined;
  stop: () => Promise<void>;
  isStopping: boolean;
};

const RunningEntryContext = createContext<RunningEntryControls | null>(null);

export function RunningEntryProvider({ children }: { children: ReactNode }) {
  const timer = useRunningTimer();
  const isTimerLoaded = timer.data !== undefined;
  const running = timer.data ?? null;
  const [noteState, setNoteState] = useState<RunningNote | null>(null);
  const latestNote = useRef(noteState);
  const debouncedNote = useDebounced(noteState?.local ?? "", NOTE_SAVE_DEBOUNCE_MS);
  const { mutateAsync: patchEntry } = usePatchEntry();
  const stopTimer = useStopTimer();
  const [isStopping, setIsStopping] = useState(false);
  const toast = useToast();
  const announceStop = useAnnounceStop();
  const problem = useSyncExternalStore(subscribeToTexts, () =>
    running ? keptText(entryNoteId(running.id))?.problem : undefined,
  );
  const { save, retry } = useMemo(
    () =>
      createNoteSaver(async (entryId, note) => {
        await patchEntry({ id: entryId, patch: { note } });
        setNoteState((state) => (state?.entryId === entryId ? { ...state, synced: note } : state));
      }),
    [patchEntry],
  );

  useEffect(() => {
    latestNote.current = noteState;
  }, [noteState]);

  useEffect(() => {
    const leftBehind = noteLeftBehind(latestNote.current, running);

    if (leftBehind) {
      save(leftBehind.entryId, leftBehind.note).catch((error: unknown) =>
        toast({
          message: hasErrorCode(error, "not_found")
            ? "The previous timer was deleted elsewhere, so the last text of its note is gone."
            : `The previous timer's note wasn't saved: ${errorMessage(error)} Edit that entry to see your text.`,
        }),
      );
    }

    setNoteState((current) =>
      followRunningEntry(current, running, running && unsavedText(entryNoteId(running.id))),
    );
  }, [running, save, toast]);

  // The field shows its own error, but it can be closed or on another page by the time a save fails.
  useEffect(() => {
    const note = noteState && noteToSave(noteState, debouncedNote);

    if (noteState && note !== null && !validateNote(note)) {
      save(noteState.entryId, note).catch((error: unknown) =>
        toast({ message: `The note wasn't saved: ${errorMessage(error)}` }),
      );
    }
  }, [debouncedNote, noteState, save, toast]);

  // Notes that failed to save, or were left behind by a reload or an ended session.
  useEffect(() => {
    if (!isTimerLoaded) {
      return;
    }

    const retryRound = () => retry(latestNote.current?.entryId);

    retryRound();
    const rounds = setInterval(retryRound, NOTE_RETRY_MS);
    return () => clearInterval(rounds);
  }, [isTimerLoaded, retry]);

  useEffect(() => {
    const warnAboutUnsavedNotes = (event: BeforeUnloadEvent) => {
      if (unsavedEntryNotes().length > 0) {
        event.preventDefault();
      }
    };

    window.addEventListener("beforeunload", warnAboutUnsavedNotes);
    return () => window.removeEventListener("beforeunload", warnAboutUnsavedNotes);
  }, []);

  // An Undo offered earlier calls this later, so it reads the note of that moment.
  const saveNote = useCallback(async () => {
    const current = latestNote.current;

    if (current && current.local !== current.synced) {
      await save(current.entryId, current.local).catch((error: unknown) => {
        throw new NoteNotSavedError(`The note wasn't saved: ${errorMessage(error)}`);
      });
    }
  }, [save]);

  const stop = () => {
    setIsStopping(true);

    return saveNote()
      .then(() => stopTimer.mutateAsync(undefined))
      .then((entry) => {
        const endedAt = new Date(entry.endedAt ?? entry.startedAt);
        const minutes = minutesBetween(new Date(entry.startedAt), endedAt);
        announceStop(entry, `Stopped “${entry.title}” · ${formatDuration(minutes)}`);
      })
      .catch((error: unknown) => toast({ message: errorMessage(error) }))
      .finally(() => setIsStopping(false));
  };

  const setNote = (local: string) => {
    if (!noteState) {
      return;
    }

    if (local === noteState.synced) {
      dropText(entryNoteId(noteState.entryId));
    } else {
      keepText(entryNoteId(noteState.entryId), local);
    }

    setNoteState({ ...noteState, local });
  };

  const note =
    noteState?.entryId === running?.id ? (noteState?.local ?? "") : (running?.note ?? "");

  return (
    <RunningEntryContext
      value={{
        note,
        setNote,
        saveNote,
        noteError: validateNote(note) ?? problem,
        stop,
        isStopping,
      }}
    >
      {children}
    </RunningEntryContext>
  );
}

export function useRunningEntry(): RunningEntryControls {
  const controls = useContext(RunningEntryContext);

  if (!controls) {
    throw new Error("useRunningEntry must be used inside RunningEntryProvider");
  }

  return controls;
}
