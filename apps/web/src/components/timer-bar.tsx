import type { Entry } from "@jejak/shared/entries";
import type { Settings } from "@jejak/shared/settings";
import { Link } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";

import { errorMessage } from "@/lib/api";
import { isWorkDay, todayIn } from "@/lib/dates";
import { totalMinutes } from "@/lib/day-total";
import { formatElapsed } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { useProjectChoice } from "@/lib/project-choice";
import {
  type TimerStart,
  useDaysOff,
  useEntries,
  useRunningTimer,
  useSettings,
} from "@/lib/queries";
import { validateTitleAndTicket } from "@/lib/validation";

import { RunningUsage, useHasClients } from "./client-usage";
import { EntryTitle } from "./entry-title";
import { EditIcon, PlayIcon, StopIcon } from "./icons";
import { Modal } from "./modal";
import { NoteField } from "./note-field";
import { TargetStatus } from "./progress";
import { ProjectPicker } from "./project-picker";
import { useRunningEntry } from "./running-entry";
import { useTimerActions } from "./timer-actions";
import { useToast } from "./toast";
import { WorkField } from "./work-field";

const NOTE_TITLE_ID = "bar-note-title";
const barClass =
  "flex min-h-14 items-center gap-2.5 border-t border-line px-3.5 py-2 sm:px-5 print:hidden";

export function TimerBar() {
  const settings = useSettings().data;
  const running = useRunningTimer();

  if (running.isError && running.data === undefined) {
    return (
      <div className={barClass}>
        <p role="alert" className="text-danger">
          Couldn't load the timer.
        </p>
        <button type="button" className="btn" onClick={() => void running.refetch()}>
          Try again
        </button>
      </div>
    );
  }

  if (!settings || running.data === undefined) {
    return <div className={barClass} />;
  }

  if (running.data) {
    return <RunningBar key={running.data.id} running={running.data} settings={settings} />;
  }

  return <StartBar />;
}

function RunningBar({ running, settings }: { running: Entry; settings: Settings }) {
  const now = useNow();
  const entry = useRunningEntry();
  const hasClients = useHasClients();
  const toast = useToast();
  const [isEditingNote, setIsEditingNote] = useState(false);
  const firstLine = entry.note.split("\n").find((line) => line.trim() !== "");

  const closeNote = () => {
    setIsEditingNote(false);
    entry.saveNote().catch((error: unknown) => toast({ message: errorMessage(error) }));
  };

  return (
    <section aria-label="Running timer" className={`${barClass} bg-accent-soft`}>
      <button
        type="button"
        className="btn btn-primary btn-icon"
        aria-label="Stop timer"
        onClick={entry.stop}
        disabled={entry.isStopping}
      >
        <StopIcon />
      </button>
      <span className="text-lg font-semibold tabular-nums">
        {formatElapsed(new Date(running.startedAt), now)}
      </span>
      {running.taskKey && (
        <span className="flex-none text-sm text-muted tabular-nums max-sm:hidden">
          {running.taskKey}
        </span>
      )}
      <span className="min-w-0 truncate font-medium">
        {running.taskKey ? (
          <EntryTitle entry={running} />
        ) : (
          <Link to="/day" className="hover:underline">
            {running.title}
          </Link>
        )}
      </span>
      <span className="flex-none tabular-nums max-desk:hidden">
        {hasClients === true && <RunningUsage running={running} now={now} />}
        {hasClients === false && <TimeLeftToday settings={settings} now={now} />}
      </span>
      <button
        type="button"
        className="btn min-w-0 justify-start font-normal max-sm:ml-auto max-sm:min-w-11 max-sm:flex-none max-sm:justify-center sm:flex-[0_1_320px]"
        aria-label={firstLine ? `Edit note: ${firstLine}` : "Add a note"}
        onClick={() => setIsEditingNote(true)}
      >
        <span className="sm:hidden">
          <EditIcon />
        </span>
        <span className="truncate max-sm:hidden">{firstLine ?? "Add a note"}</span>
      </button>
      <Modal
        titleId={NOTE_TITLE_ID}
        isOpen={isEditingNote}
        onClose={closeNote}
        isWide
        closesOnBackdrop
      >
        <div className="grid gap-4 p-5">
          <h2 id={NOTE_TITLE_ID} className="text-xl wrap-anywhere">
            {running.title}
          </h2>
          <NoteField
            id="bar-note"
            label="What are you doing?"
            note={entry.note}
            onNote={entry.setNote}
            error={entry.noteError}
          />
          <div className="flex justify-end">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setIsEditingNote(false)}
            >
              Done
            </button>
          </div>
        </div>
      </Modal>
    </section>
  );
}

function TimeLeftToday({ settings, now }: { settings: Settings; now: Date }) {
  const today = todayIn(settings.timezone, now);
  const entries = useEntries({ from: today, to: today }).data;
  const daysOff = useDaysOff({ from: today, to: today }).data;

  if (!entries || !daysOff || daysOff.length > 0 || !isWorkDay(today, settings.workDays)) {
    return null;
  }

  return <TargetStatus tracked={totalMinutes(entries, now)} target={settings.dailyTargetMinutes} />;
}

function StartBar() {
  const [title, setTitle] = useState("");
  const [ticket, setTicket] = useState("");
  const [error, setError] = useState<string>();
  const { projectId, pickProject } = useProjectChoice();
  const { startTimer, isStarting } = useTimerActions();
  const toast = useToast();

  const changeTitle = (value: string, pastTicket: string) => {
    setTitle(value);
    setTicket(pastTicket);
    setError(undefined);
  };

  const start = (input: TimerStart) =>
    void startTimer(input).catch((failure: unknown) => toast({ message: errorMessage(failure) }));

  const startTyped = () => {
    const found = validateTitleAndTicket(title, ticket).title;
    setError(found);

    if (!found) {
      start({ title, ticket, note: "", projectId });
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
      className={`${barClass} flex-wrap bg-surface`}
    >
      {error && (
        <p id="bar-title-error" role="alert" className="basis-full text-sm text-danger">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn-icon" aria-label="Start timer" disabled={isStarting}>
        <PlayIcon />
      </button>
      <div className="flex min-w-0 max-w-130 flex-1">
        <WorkField
          id="bar-title"
          ariaLabel="What are you working on?"
          placeholder="What are you working on?"
          value={title}
          onValue={changeTitle}
          onPickTask={(task) => start({ taskId: task.id, note: "" })}
          onPickFree={startTyped}
          suggestsPastTitles
          isInvalid={Boolean(error)}
          errorId="bar-title-error"
          opensUp
        />
      </div>
      <ProjectPicker id="bar-project" projectId={projectId} onPick={pickProject} isCompact />
    </form>
  );
}
