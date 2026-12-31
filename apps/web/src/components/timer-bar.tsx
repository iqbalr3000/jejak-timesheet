import type { Entry } from "@jejak/shared/entries";
import type { Settings } from "@jejak/shared/settings";
import { Link } from "@tanstack/react-router";
import { type FormEvent, useId, useState } from "react";

import { isWorkDay, todayIn } from "@/lib/dates";
import { totalMinutes } from "@/lib/day-total";
import { formatElapsed } from "@/lib/format";
import { useDebounced, useNow } from "@/lib/hooks";
import {
  useDaysOff,
  useEntries,
  useRunningTimer,
  useSettings,
  useStartTimer,
  useTitles,
} from "@/lib/queries";
import { validateTitleAndTicket } from "@/lib/validation";

import { EditIcon, PlayIcon, StopIcon } from "./icons";
import { Modal } from "./modal";
import { NoteField } from "./note-field";
import { TargetStatus } from "./progress";
import { useRunningEntry } from "./running-entry";
import { useToast } from "./toast";

const SUGGEST_DEBOUNCE_MS = 250;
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
  const toast = useToast();
  const [isEditingNote, setIsEditingNote] = useState(false);
  const firstLine = entry.note.split("\n").find((line) => line.trim() !== "");

  const closeNote = () => {
    setIsEditingNote(false);
    entry
      .saveNote()
      .catch((error: Error) => toast({ message: `The note wasn't saved: ${error.message}` }));
  };

  return (
    <section aria-label="Running timer" className={`${barClass} bg-accent-soft`}>
      <button
        type="button"
        className="btn btn-primary btn-icon"
        aria-label="Stop timer"
        onClick={entry.stop}
        disabled={entry.isBusy}
      >
        <StopIcon />
      </button>
      <span className="text-lg font-semibold tabular-nums">
        {formatElapsed(new Date(running.startedAt), now)}
      </span>
      {running.ticket && <span className="chip max-sm:hidden">{running.ticket}</span>}
      <Link to="/" className="min-w-0 truncate font-medium hover:underline">
        {running.title}
      </Link>
      <span className="flex-none tabular-nums max-desk:hidden">
        <TimeLeftToday settings={settings} now={now} />
      </span>
      <button
        type="button"
        className="btn ml-auto min-w-0 font-normal max-sm:min-w-11 max-sm:flex-none sm:max-w-80"
        aria-label={firstLine ? `Edit note: ${firstLine}` : "Add a note"}
        onClick={() => setIsEditingNote(true)}
      >
        <EditIcon />
        <span className="truncate max-sm:hidden">{firstLine ?? "Add a note"}</span>
      </button>
      <Modal titleId={NOTE_TITLE_ID} isOpen={isEditingNote} onClose={closeNote} isWide>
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
  const listId = useId();
  const [title, setTitle] = useState("");
  const [ticket, setTicket] = useState("");
  const [error, setError] = useState<string>();
  const query = useDebounced(title.trim(), SUGGEST_DEBOUNCE_MS);
  const suggestions = useTitles(query).data ?? [];
  const start = useStartTimer();
  const toast = useToast();

  const changeTitle = (value: string) => {
    setTitle(value);
    setTicket(suggestions.find((suggestion) => suggestion.title === value)?.ticket ?? "");
    setError(undefined);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = validateTitleAndTicket(title, ticket).title;
    setError(found);

    if (found) {
      return;
    }

    start.mutate(
      { title, ticket, note: "" },
      {
        onSuccess: ({ started }) => toast({ message: `Started “${started.title}”` }),
        onError: (failure) => toast({ message: failure.message }),
      },
    );
  };

  return (
    <form
      onSubmit={submit}
      noValidate
      aria-label="Start timer"
      className={`${barClass} bg-surface`}
    >
      <button
        type="submit"
        className="btn btn-icon"
        aria-label="Start timer"
        disabled={start.isPending}
      >
        <PlayIcon />
      </button>
      <input
        className="field max-w-130"
        list={listId}
        autoComplete="off"
        aria-label="What are you working on?"
        placeholder="What are you working on?"
        value={title}
        onChange={(event) => changeTitle(event.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? "bar-title-error" : undefined}
      />
      <datalist id={listId}>
        {suggestions.map((suggestion) => (
          <option key={`${suggestion.title}|${suggestion.ticket ?? ""}`} value={suggestion.title}>
            {suggestion.ticket ?? ""}
          </option>
        ))}
      </datalist>
      {error && (
        <p id="bar-title-error" role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
    </form>
  );
}
