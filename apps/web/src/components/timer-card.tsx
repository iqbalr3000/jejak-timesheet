import type { Entry } from "@jejak/shared/entries";
import { formatDuration, minutesBetween } from "@jejak/shared/time";
import { type FormEvent, useEffect, useState } from "react";

import { formatElapsed, startedLabel } from "@/lib/format";
import { useDebounced } from "@/lib/hooks";
import { type NoteState, noteToSave, receiveServerNote } from "@/lib/note-sync";
import { usePatchEntry, useStartTimer, useStopTimer } from "@/lib/queries";
import { validateTitleAndTicket } from "@/lib/validation";

import { PlayIcon, StopIcon } from "./icons";
import { TitleFields } from "./title-fields";
import { useToast } from "./toast";

const NOTE_SAVE_DEBOUNCE_MS = 500;

type Props = {
  running: Entry | null;
  now: Date;
  timeZone: string;
  onSwitch: () => void;
};

export function TimerCard({ running, now, timeZone, onSwitch }: Props) {
  if (running) {
    return (
      <RunningTimer
        key={running.id}
        running={running}
        now={now}
        timeZone={timeZone}
        onSwitch={onSwitch}
      />
    );
  }

  return <StartTimerForm />;
}

function StartTimerForm() {
  const [title, setTitle] = useState("");
  const [ticket, setTicket] = useState("");
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const start = useStartTimer();
  const toast = useToast();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = validateTitleAndTicket(title, ticket);
    setErrors(found);

    if (Object.keys(found).length > 0) {
      return;
    }

    start.mutate(
      { title, ticket, note },
      {
        onSuccess: ({ started }) => {
          toast({ message: `Started “${started.title}”` });
          setTitle("");
          setTicket("");
          setNote("");
        },
        onError: (error) => toast({ message: error.message }),
      },
    );
  };

  return (
    <form
      onSubmit={submit}
      noValidate
      aria-label="Start timer"
      className="mb-10 grid gap-4 rounded-card border border-line p-5"
    >
      <TitleFields
        idPrefix="timer"
        titleLabel="What are you working on?"
        title={title}
        ticket={ticket}
        onTitle={setTitle}
        onTicket={setTicket}
        errors={errors}
      />
      <div>
        <label htmlFor="timer-note" className="label">
          Note <span className="font-normal text-muted">(you can fill it while it runs)</span>
        </label>
        <textarea
          id="timer-note"
          className="field min-h-11 resize-y"
          rows={1}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={start.isPending}>
          <PlayIcon />
          {start.isPending ? "Starting…" : "Start timer"}
        </button>
        <span className="text-sm text-muted">Past tasks autocomplete with their ticket.</span>
      </div>
    </form>
  );
}

function RunningTimer({ running, now, timeZone, onSwitch }: Required<Props> & { running: Entry }) {
  const [noteState, setNoteState] = useState<NoteState>({
    local: running.note,
    synced: running.note,
  });
  const debouncedNote = useDebounced(noteState.local, NOTE_SAVE_DEBOUNCE_MS);
  const patch = usePatchEntry();
  const stop = useStopTimer();
  const toast = useToast();
  const startedAt = new Date(running.startedAt);
  const { mutate: saveNote } = patch;

  useEffect(() => {
    setNoteState((current) => receiveServerNote(current, running.note));
  }, [running.note]);

  useEffect(() => {
    const note = noteToSave(noteState, debouncedNote);

    if (note === null) {
      return;
    }

    saveNote(
      { id: running.id, patch: { note } },
      { onSuccess: () => setNoteState((current) => ({ ...current, synced: note })) },
    );
  }, [debouncedNote, noteState, running.id, saveNote]);

  const saveUnsavedNote = async () => {
    const note = noteState.local;

    if (note !== noteState.synced) {
      await patch.mutateAsync({ id: running.id, patch: { note } });
      setNoteState((current) => ({ ...current, synced: note }));
    }
  };

  const stopNow = () =>
    saveUnsavedNote()
      .then(() => stop.mutateAsync(undefined))
      .then((entry) => {
        const minutes = minutesBetween(startedAt, new Date(entry.endedAt ?? entry.startedAt));
        toast({ message: `Stopped “${entry.title}” · ${formatDuration(minutes)}` });
      })
      .catch((error: Error) => toast({ message: error.message }));

  const switchTask = () =>
    saveUnsavedNote()
      .then(onSwitch)
      .catch((error: Error) => toast({ message: `The note wasn't saved: ${error.message}` }));

  return (
    <section
      aria-label="Running timer"
      className="mb-10 grid gap-4 rounded-card border border-accent bg-accent-soft p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            {running.ticket && <span className="chip">{running.ticket}</span>}
            <h2 className="text-xl break-words">{running.title}</h2>
          </div>
          <p className="mt-1 text-muted">Started {startedLabel(startedAt, now, timeZone)}</p>
        </div>
        <p className="font-display text-5xl leading-none font-medium tabular-nums">
          {formatElapsed(startedAt, now)}
        </p>
      </div>
      <div>
        <label htmlFor="running-note" className="label">
          What are you doing?
        </label>
        <textarea
          id="running-note"
          className="field min-h-18 resize-y"
          value={noteState.local}
          onChange={(event) => {
            const local = event.target.value;
            setNoteState((current) => ({ ...current, local }));
          }}
        />
        {patch.isError && (
          <p className="mt-1 text-sm text-danger">The note wasn't saved: {patch.error.message}</p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="btn btn-primary"
          onClick={stopNow}
          disabled={stop.isPending || patch.isPending}
        >
          <StopIcon />
          {stop.isPending ? "Stopping…" : "Stop"}
        </button>
        <button type="button" className="btn" onClick={switchTask}>
          Switch task
        </button>
        <span className="text-sm text-muted">Starting another task stops this one.</span>
      </div>
    </section>
  );
}
