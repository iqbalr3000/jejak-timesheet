import type { Entry } from "@jejak/shared/entries";
import { type FormEvent, useState } from "react";

import { formatElapsed, startedLabel } from "@/lib/format";
import { useStartTimer } from "@/lib/queries";
import { validateTitleAndTicket } from "@/lib/validation";

import { PlayIcon, StopIcon } from "./icons";
import { NoteField } from "./note-field";
import { useRunningEntry } from "./running-entry";
import { TitleFields } from "./title-fields";
import { useToast } from "./toast";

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
      className="mb-7 grid gap-3 rounded-card border border-line p-4"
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
          className="field field-note min-h-28!"
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={start.isPending}>
          <PlayIcon />
          {start.isPending ? "Starting…" : "Start timer"}
        </button>
        <span className="text-muted">Past tasks autocomplete with their ticket.</span>
      </div>
    </form>
  );
}

function RunningTimer({ running, now, timeZone, onSwitch }: Required<Props> & { running: Entry }) {
  const entry = useRunningEntry();
  const toast = useToast();
  const startedAt = new Date(running.startedAt);

  const switchTask = () =>
    entry
      .saveNote()
      .then(onSwitch)
      .catch((error: Error) => toast({ message: `The note wasn't saved: ${error.message}` }));

  return (
    <section
      aria-label="Running timer"
      className="mb-7 grid gap-3 rounded-card border border-accent bg-accent-soft p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {running.ticket && <span className="chip">{running.ticket}</span>}
            <h3 className="text-lg wrap-anywhere">{running.title}</h3>
          </div>
          <p className="text-muted">Started {startedLabel(startedAt, now, timeZone)}</p>
        </div>
        <p className="text-[38px] leading-none font-semibold tracking-tight tabular-nums">
          {formatElapsed(startedAt, now)}
        </p>
      </div>
      <NoteField
        id="running-note"
        label="What are you doing?"
        note={entry.note}
        onNote={entry.setNote}
        error={entry.noteError}
      />
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className="btn btn-primary"
          onClick={entry.stop}
          disabled={entry.isBusy}
        >
          <StopIcon />
          {entry.isStopping ? "Stopping…" : "Stop"}
        </button>
        <button type="button" className="btn" onClick={switchTask}>
          Switch task
        </button>
        <span className="text-muted">Starting another task stops this one.</span>
      </div>
    </section>
  );
}
