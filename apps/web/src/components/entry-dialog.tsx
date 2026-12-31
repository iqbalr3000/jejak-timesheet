import { type Entry, overlapDetailsSchema } from "@jejak/shared/entries";
import { formatDuration, localDate, localTime, minutesBetween } from "@jejak/shared/time";
import { type FormEvent, useEffect, useRef, useState } from "react";

import { ApiError, fieldErrors } from "@/lib/api";
import { longDate } from "@/lib/dates";
import { type EntryFormState, editChanges, formInstants } from "@/lib/entry-form";
import { timeRange } from "@/lib/format";
import { useCreateEntry, usePatchEntry, useStartTimer } from "@/lib/queries";
import { validateTitleAndTicket } from "@/lib/validation";

import { FieldError } from "./field-error";
import { TitleFields } from "./title-fields";
import { useToast } from "./toast";

export type DialogMode =
  { kind: "add"; date: string } | { kind: "edit"; entry: Entry } | { kind: "switch" };

type Props = {
  mode: DialogMode | null;
  timeZone: string;
  onClose: () => void;
};

type FormState = EntryFormState;

const headings = { add: "Add time", edit: "Edit entry", switch: "Switch task" };

function initialState(mode: DialogMode, timeZone: string): FormState {
  if (mode.kind !== "edit") {
    const date = mode.kind === "add" ? mode.date : "";
    return { title: "", ticket: "", note: "", date, start: "", end: "" };
  }

  const { entry } = mode;
  const startedAt = new Date(entry.startedAt);
  const endedAt = new Date(entry.endedAt ?? entry.startedAt);

  return {
    title: entry.title,
    ticket: entry.ticket ?? "",
    note: entry.note,
    date: localDate(startedAt, timeZone),
    start: localTime(startedAt, timeZone),
    end: localTime(endedAt, timeZone),
  };
}

function overlapMessage(error: unknown, timeZone: string): string | null {
  if (!(error instanceof ApiError) || error.code !== "overlap") {
    return null;
  }

  const details = overlapDetailsSchema.safeParse(error.details);

  if (!details.success) {
    return "This overlaps another entry. Change the start or end.";
  }

  const { conflict } = details.data;
  const range = timeRange(conflict.startedAt, conflict.endedAt, timeZone);
  return `This overlaps “${conflict.title}” (${range}). Change the start or end, or edit that entry first.`;
}

export function EntryDialog({ mode, timeZone, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;

    if (mode && !element?.open) {
      element?.showModal();
    }

    if (!mode && element?.open) {
      element.close();
    }
  }, [mode]);

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      aria-labelledby="entry-dialog-title"
      className="m-auto w-[min(720px,calc(100vw-32px))] rounded-xl border border-line bg-bg p-0 text-ink shadow-2xl"
    >
      {mode && <EntryForm key={formKey(mode)} mode={mode} timeZone={timeZone} onDone={onClose} />}
    </dialog>
  );
}

function formKey(mode: DialogMode): string {
  return mode.kind === "edit" ? `edit-${mode.entry.id}` : mode.kind;
}

function EntryForm({
  mode,
  timeZone,
  onDone,
}: {
  mode: DialogMode;
  timeZone: string;
  onDone: () => void;
}) {
  const [initial] = useState(() => initialState(mode, timeZone));
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState("");
  const create = useCreateEntry();
  const patch = usePatchEntry();
  const start = useStartTimer();
  const toast = useToast();
  const isPending = create.isPending || patch.isPending || start.isPending;
  const endsNextDay = form.start !== "" && form.end !== "" && form.end < form.start;

  const set = (field: keyof FormState) => (value: string) =>
    setForm((current) => ({ ...current, [field]: value }));

  const showServerError = (error: unknown) => {
    setErrors(fieldErrors(error));
    setFormError(overlapMessage(error, timeZone) ?? (error instanceof Error ? error.message : ""));
  };

  const switchTask = () =>
    start.mutate(
      { title: form.title, ticket: form.ticket, note: form.note },
      {
        onSuccess: ({ stopped, started }) => {
          toast({
            message: stopped
              ? `Stopped “${stopped.title}” and started “${started.title}”`
              : `Started “${started.title}”`,
          });
          onDone();
        },
        onError: showServerError,
      },
    );

  const saveTimes = () => {
    if (!form.date || !form.start || !form.end) {
      setErrors({ end: "Pick a date, a start and an end." });
      return;
    }

    const timesTouched =
      mode.kind !== "edit" ||
      form.date !== initial.date ||
      form.start !== initial.start ||
      form.end !== initial.end;

    if (timesTouched && form.end === form.start) {
      setErrors({ end: "The end must be after the start." });
      return;
    }

    const { startedAt, endedAt } = formInstants(form, timeZone);
    const onSuccess = () => {
      const added = `Added ${formatDuration(minutesBetween(startedAt, endedAt))} to ${longDate(form.date)}`;
      toast({ message: mode.kind === "edit" ? "Entry updated" : added });
      onDone();
    };

    if (mode.kind === "edit") {
      const changes = editChanges(initial, form, timeZone);
      patch.mutate({ id: mode.entry.id, patch: changes }, { onSuccess, onError: showServerError });
      return;
    }

    const draft = {
      title: form.title,
      ticket: form.ticket,
      note: form.note,
      startedAt: startedAt.toISOString(),
      endedAt: endedAt.toISOString(),
    };
    create.mutate(draft, { onSuccess, onError: showServerError });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFormError("");
    const found = validateTitleAndTicket(form.title, form.ticket);
    setErrors(found);

    if (Object.keys(found).length > 0) {
      return;
    }

    if (mode.kind === "switch") {
      switchTask();
      return;
    }

    saveTimes();
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 p-6">
      <h2 id="entry-dialog-title" className="text-xl">
        {headings[mode.kind]}
      </h2>
      {formError && (
        <p role="alert" className="rounded-lg bg-danger-soft p-3 text-sm text-danger">
          {formError}
        </p>
      )}
      <TitleFields
        idPrefix="entry"
        titleLabel="Task"
        title={form.title}
        ticket={form.ticket}
        onTitle={set("title")}
        onTicket={set("ticket")}
        errors={errors}
      />
      {mode.kind !== "switch" && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label htmlFor="entry-date" className="label">
              Date
            </label>
            <input
              id="entry-date"
              type="date"
              className="field"
              value={form.date}
              onChange={(event) => set("date")(event.target.value)}
            />
          </div>
          <div>
            <label htmlFor="entry-start" className="label">
              Start
            </label>
            <input
              id="entry-start"
              type="time"
              className="field"
              value={form.start}
              onChange={(event) => set("start")(event.target.value)}
            />
          </div>
          <div>
            <label htmlFor="entry-end" className="label">
              End {endsNextDay && <span className="font-normal text-muted">(next day)</span>}
            </label>
            <input
              id="entry-end"
              type="time"
              className="field"
              value={form.end}
              onChange={(event) => set("end")(event.target.value)}
              aria-invalid={Boolean(errors.end ?? errors.endedAt)}
              aria-describedby={errors.end || errors.endedAt ? "entry-end-error" : undefined}
            />
            <FieldError id="entry-end-error" message={errors.end ?? errors.endedAt} />
          </div>
        </div>
      )}
      <div>
        <label htmlFor="entry-note" className="label">
          What did you do?
        </label>
        <textarea
          id="entry-note"
          className="field field-note min-h-56!"
          value={form.note}
          onChange={(event) => set("note")(event.target.value)}
        />
      </div>
      <div className="flex flex-wrap justify-end gap-3">
        <button type="button" className="btn" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={isPending}>
          {isPending ? "Saving…" : mode.kind === "switch" ? "Start this task" : "Save"}
        </button>
      </div>
    </form>
  );
}
