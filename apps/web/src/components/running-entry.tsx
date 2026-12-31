import { formatDuration, minutesBetween } from "@jejak/shared/time";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

import { useDebounced } from "@/lib/hooks";
import { followRunningEntry, noteLeftBehind, noteToSave, type RunningNote } from "@/lib/note-sync";
import { usePatchEntry, useRunningTimer, useStopTimer } from "@/lib/queries";

import { useToast } from "./toast";

const NOTE_SAVE_DEBOUNCE_MS = 500;

type RunningEntryControls = {
  note: string;
  setNote: (note: string) => void;
  saveNote: () => Promise<void>;
  noteError: string | undefined;
  stop: () => Promise<void>;
  isStopping: boolean;
  isBusy: boolean;
};

const RunningEntryContext = createContext<RunningEntryControls | null>(null);

export function RunningEntryProvider({ children }: { children: ReactNode }) {
  const running = useRunningTimer().data ?? null;
  const [noteState, setNoteState] = useState<RunningNote | null>(null);
  const latestNote = useRef(noteState);
  const debouncedNote = useDebounced(noteState?.local ?? "", NOTE_SAVE_DEBOUNCE_MS);
  const patch = usePatchEntry();
  const stopTimer = useStopTimer();
  const toast = useToast();
  const { mutateAsync: patchEntry } = patch;

  const save = useCallback(
    async (entryId: string, note: string) => {
      await patchEntry({ id: entryId, patch: { note } });
      setNoteState((current) =>
        current?.entryId === entryId ? { ...current, synced: note } : current,
      );
    },
    [patchEntry],
  );

  const saveInBackground = useCallback(
    (entryId: string, note: string) =>
      void save(entryId, note).catch((error: Error) =>
        toast({ message: `The note wasn't saved: ${error.message}` }),
      ),
    [save, toast],
  );

  useEffect(() => {
    latestNote.current = noteState;
  }, [noteState]);

  useEffect(() => {
    const leftBehind = noteLeftBehind(latestNote.current, running);

    if (leftBehind) {
      saveInBackground(leftBehind.entryId, leftBehind.note);
    }

    setNoteState((current) => followRunningEntry(current, running));
  }, [running, saveInBackground]);

  useEffect(() => {
    const note = noteState && noteToSave(noteState, debouncedNote);

    if (noteState && note !== null) {
      saveInBackground(noteState.entryId, note);
    }
  }, [debouncedNote, noteState, saveInBackground]);

  const saveNote = async () => {
    if (noteState && noteState.local !== noteState.synced) {
      await save(noteState.entryId, noteState.local);
    }
  };

  const stop = () =>
    saveNote()
      .then(() => stopTimer.mutateAsync(undefined))
      .then((entry) => {
        const endedAt = new Date(entry.endedAt ?? entry.startedAt);
        const minutes = minutesBetween(new Date(entry.startedAt), endedAt);
        toast({ message: `Stopped “${entry.title}” · ${formatDuration(minutes)}` });
      })
      .catch((error: Error) => toast({ message: error.message }));

  const setNote = (local: string) => setNoteState((current) => current && { ...current, local });

  return (
    <RunningEntryContext
      value={{
        note: noteState?.entryId === running?.id ? (noteState?.local ?? "") : (running?.note ?? ""),
        setNote,
        saveNote,
        noteError: patch.error?.message,
        stop,
        isStopping: stopTimer.isPending,
        isBusy: stopTimer.isPending || patch.isPending,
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
