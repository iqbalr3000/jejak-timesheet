import type { Entry } from "@jejak/shared/entries";
import { type FormEvent, useRef, useState } from "react";

import { errorMessage } from "@/lib/api";
import { formatElapsed, startedLabel } from "@/lib/format";
import { rememberProject, useProjectChoice } from "@/lib/project-choice";
import { type TimerStart, usePatchEntry } from "@/lib/queries";
import {
  entryNoteId,
  keepText,
  moveDraftToEntry,
  TIMER_NOTE,
  unsavedText,
} from "@/lib/unsaved-text";
import { validateNote, validateTitleAndTicket } from "@/lib/validation";

import { RunningUsage } from "./client-usage";
import { EntryTitle } from "./entry-title";
import { FieldError } from "./field-error";
import { PlayIcon, StopIcon } from "./icons";
import { NOTE_PLACEHOLDER, NoteField } from "./note-field";
import { ProjectLabel } from "./project-label";
import { ProjectPicker } from "./project-picker";
import { useRunningEntry } from "./running-entry";
import { useTimerActions } from "./timer-actions";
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
  const [note, setNote] = useState(() => unsavedText(TIMER_NOTE) ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { projectId, pickProject } = useProjectChoice();
  const { startTimer, isStarting } = useTimerActions();
  const toast = useToast();
  const startedEntryId = useRef<string>(undefined);

  // The form stays on screen for a moment after the timer started; what is typed then is its note.
  const typeNote = (text: string) => {
    setNote(text);
    keepText(startedEntryId.current ? entryNoteId(startedEntryId.current) : TIMER_NOTE, text);
  };

  const start = (input: TimerStart) => {
    const noteProblem = validateNote(note);

    if (noteProblem) {
      setErrors({ note: noteProblem });
      return;
    }

    const onStarted = ({ id }: Entry) => {
      startedEntryId.current = id;
      moveDraftToEntry(id, note);
    };

    void startTimer(input, { onStarted }).catch((error: unknown) =>
      toast({ message: errorMessage(error) }),
    );
  };

  const startTyped = () => {
    const found = validateTitleAndTicket(title, ticket);
    setErrors(found);

    if (Object.keys(found).length === 0) {
      start({ title, ticket, note, projectId });
    }
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    startTyped();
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
        onPickTask={(task) => start({ taskId: task.id, note })}
        onPickFree={startTyped}
        errors={errors}
        projectField={
          <ProjectPicker id="timer-project" projectId={projectId} onPick={pickProject} />
        }
      />
      <div>
        <label htmlFor="timer-note" className="label">
          Note <span className="font-normal text-muted">(you can fill it while it runs)</span>
        </label>
        <textarea
          id="timer-note"
          className="field field-note min-h-28!"
          placeholder={NOTE_PLACEHOLDER}
          value={note}
          onChange={(event) => typeNote(event.target.value)}
          aria-invalid={Boolean(errors.note)}
          aria-describedby={errors.note ? "timer-note-error" : undefined}
        />
        <FieldError id="timer-note-error" message={errors.note} />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={isStarting}>
          <PlayIcon />
          {isStarting ? "Starting…" : "Start timer"}
        </button>
        <span className="text-muted">
          Picking a task starts it right away, with its project and ticket.
        </span>
      </div>
    </form>
  );
}

function RunningProject({ running }: { running: Entry }) {
  const patch = usePatchEntry();
  const picked = patch.isPending ? patch.variables.patch.projectId : undefined;

  const pick = (projectId: string | null) =>
    patch.mutate(
      { id: running.id, patch: { projectId } },
      { onSuccess: () => rememberProject(projectId) },
    );

  return (
    <div className="sm:max-w-70">
      <ProjectPicker
        id="running-project"
        projectId={picked === undefined ? running.projectId : picked}
        onPick={pick}
        error={patch.error ? `The project wasn't changed: ${errorMessage(patch.error)}` : undefined}
      />
    </div>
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
      .catch((error: unknown) => toast({ message: errorMessage(error) }));

  return (
    <section
      aria-label="Running timer"
      className="mb-7 grid grid-cols-1 gap-3 rounded-card border border-accent bg-accent-soft p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {running.ticket && (
              <span className="chip max-w-full truncate" title={running.ticket}>
                {running.ticket}
              </span>
            )}
            <h3 className="text-lg wrap-anywhere">
              <EntryTitle entry={running} />
            </h3>
          </div>
          <p className="flex flex-wrap items-center gap-x-2.5 text-muted">
            Started {startedLabel(startedAt, now, timeZone)}
            {running.taskKey && (
              <ProjectLabel projectId={running.projectId} taskKey={running.taskKey} />
            )}
          </p>
        </div>
        <div className="sm:text-right">
          <p className="text-[38px] leading-none font-semibold tracking-tight tabular-nums">
            {formatElapsed(startedAt, now)}
          </p>
          <p className="mt-1 tabular-nums">
            <RunningUsage running={running} now={now} />
          </p>
        </div>
      </div>
      {!running.taskKey && <RunningProject running={running} />}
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
          disabled={entry.isStopping}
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
