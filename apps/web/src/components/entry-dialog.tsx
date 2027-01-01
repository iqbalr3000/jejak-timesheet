import { type Entry, overlapDetailsSchema } from "@jejak/shared/entries";
import { formatDuration, localDate, localTime, minutesBetween } from "@jejak/shared/time";
import { type FormEvent, useEffect, useRef, useState } from "react";

import { ApiError, errorMessage, fieldErrors } from "@/lib/api";
import { longDate } from "@/lib/dates";
import {
  type EntryFormState,
  editChanges,
  formInstants,
  type LinkedTask,
  nextFreeTimes,
  valuesBefore,
} from "@/lib/entry-form";
import { focusWhenDialogOpens } from "@/lib/focus";
import { timeRange } from "@/lib/format";
import { rememberProject, useProjectChoice } from "@/lib/project-choice";
import { type TimerStart, useCreateEntry, useDeleteEntry, usePatchEntry } from "@/lib/queries";
import { dropText, entryNoteId, TIMER_NOTE, unsavedText } from "@/lib/unsaved-text";
import { validateNote, validateTitleAndTicket } from "@/lib/validation";

import { FieldError } from "./field-error";
import { LinkedTaskField, PickedTask } from "./linked-task-field";
import { NOTE_PLACEHOLDER } from "./note-field";
import { ProjectPicker } from "./project-picker";
import { useRemoveEntry } from "./remove-entry";
import { useTimerActions } from "./timer-actions";
import { TitleFields } from "./title-fields";
import { useToast } from "./toast";
import { useUndoable } from "./undo";

export type DialogMode =
  | { kind: "add"; date: string; entries?: Entry[]; task?: LinkedTask }
  | { kind: "edit"; entry: Entry }
  | { kind: "switch" };

type Props = {
  mode: DialogMode | null;
  timeZone: string;
  onClose: () => void;
};

type FormState = EntryFormState;

const headings = { add: "Add time", edit: "Edit time", switch: "Switch task" };
const submitLabels = { add: "Add time", edit: "Save", switch: "Start this task" };
const titleLabels = {
  add: "What did you work on?",
  edit: "Title",
  switch: "What are you working on?",
};

function linkedTaskOf({ taskId, taskKey, projectId }: Entry): LinkedTask | null {
  return taskId && taskKey && projectId ? { id: taskId, key: taskKey, projectId } : null;
}

function initialState(mode: DialogMode, timeZone: string): FormState {
  const empty = { title: "", ticket: "", note: "", projectId: null, start: "", end: "" };

  if (mode.kind === "switch") {
    return { ...empty, note: unsavedText(TIMER_NOTE) ?? "", date: "" };
  }

  if (mode.kind === "add") {
    const { date, task, entries } = mode;
    const times = entries && nextFreeTimes(entries, date, timeZone, new Date());
    return { ...empty, ...times, task, date };
  }

  const { entry } = mode;
  const startedAt = new Date(entry.startedAt);
  const endedAt = new Date(entry.endedAt ?? entry.startedAt);

  return {
    title: entry.title,
    ticket: entry.ticket ?? "",
    note: unsavedText(entryNoteId(entry.id)) ?? entry.note,
    projectId: entry.projectId,
    task: linkedTaskOf(entry),
    date: localDate(startedAt, timeZone),
    start: localTime(startedAt, timeZone),
    end: localTime(endedAt, timeZone),
  };
}

function lengthLabel(form: FormState, timeZone: string): string {
  if (!form.date || !form.start || !form.end || form.start === form.end) {
    return "";
  }

  const { startedAt, endedAt } = formInstants(form, timeZone);
  const length = formatDuration(minutesBetween(startedAt, endedAt));

  return form.end < form.start ? `${length}, ends the next day` : length;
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
  const discard = useDeleteEntry();
  const { removeEntry, isRemoving } = useRemoveEntry();
  const { startTimer, isStarting } = useTimerActions();
  const undoable = useUndoable();
  const toast = useToast();
  const isPending = create.isPending || patch.isPending || isStarting;
  const length = lengthLabel(form, timeZone);
  const newEntryTask = mode.kind === "edit" ? null : form.task;
  const startsAtTimes = mode.kind === "edit" || Boolean(initial.task);

  const set = (field: keyof Omit<FormState, "projectId" | "task">) => (value: string) =>
    setForm((current) => ({ ...current, [field]: value }));

  const newEntryProject = useProjectChoice();
  const projectId = mode.kind === "edit" ? form.projectId : newEntryProject.projectId;
  const pickProject = (picked: string | null) =>
    mode.kind === "edit"
      ? setForm((current) => ({ ...current, projectId: picked }))
      : newEntryProject.pickProject(picked);

  const showServerError = (error: unknown) => {
    setErrors(fieldErrors(error));
    setFormError(overlapMessage(error, timeZone) ?? errorMessage(error));
  };

  const start = (input: TimerStart) =>
    void startTimer(input)
      .then(() => {
        dropText(TIMER_NOTE);
        onDone();
      })
      .catch(showServerError);

  const linkTask = (task: LinkedTask | null) =>
    setForm((current) => ({ ...current, task, projectId: task?.projectId ?? current.projectId }));

  const pickTask = (task: LinkedTask) => {
    if (mode.kind === "switch") {
      start({ taskId: task.id, note: form.note });
    } else {
      linkTask(task);
    }
  };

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
    const minutes = formatDuration(minutesBetween(startedAt, endedAt));

    if (mode.kind === "edit") {
      const { entry } = mode;
      const changes = editChanges(initial, form, timeZone);
      const before = valuesBefore(entry, changes);

      patch.mutate(
        { id: entry.id, patch: changes },
        {
          onSuccess: (saved) => {
            dropText(entryNoteId(entry.id));
            toast({
              message: `Saved ${minutes} on “${saved.title}”`,
              undo: undoable(() => patch.mutateAsync({ id: entry.id, patch: before })),
            });
            onDone();
          },
          onError: showServerError,
        },
      );
      return;
    }

    const work = newEntryTask
      ? { taskId: newEntryTask.id }
      : { title: form.title, ticket: form.ticket, projectId };
    const draft = {
      ...work,
      note: form.note,
      startedAt: startedAt.toISOString(),
      endedAt: endedAt.toISOString(),
    };
    create.mutate(draft, {
      onSuccess: (entry) => {
        rememberProject(entry.projectId);
        toast({
          message: `Added ${minutes} to ${longDate(form.date)}`,
          undo: undoable(() => discard.mutateAsync(entry)),
        });
        onDone();
      },
      onError: showServerError,
    });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setFormError("");
    const found = newEntryTask ? {} : validateTitleAndTicket(form.title, form.ticket);
    const noteProblem = validateNote(form.note);

    if (noteProblem) {
      found.note = noteProblem;
    }

    setErrors(found);

    if (Object.keys(found).length > 0) {
      return;
    }

    if (mode.kind === "switch") {
      start({ title: form.title, ticket: form.ticket, note: form.note, projectId });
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
      {mode.kind === "edit" && (
        <LinkedTaskField id="entry-task" task={form.task} onPick={linkTask} error={errors.taskId} />
      )}
      {newEntryTask ? (
        <PickedTask taskKey={newEntryTask.key} onRemove={() => linkTask(null)} />
      ) : (
        <TitleFields
          idPrefix="entry"
          titleLabel={titleLabels[mode.kind]}
          title={form.title}
          ticket={form.ticket}
          onTitle={set("title")}
          onTicket={set("ticket")}
          onPickTask={mode.kind === "edit" ? undefined : pickTask}
          errors={errors}
          projectField={
            !form.task && (
              <ProjectPicker
                id="entry-project"
                projectId={projectId}
                onPick={pickProject}
                error={errors.projectId}
              />
            )
          }
        />
      )}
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
              ref={startsAtTimes ? focusWhenDialogOpens : undefined}
              id="entry-start"
              type="time"
              className="field"
              value={form.start}
              onChange={(event) => set("start")(event.target.value)}
            />
          </div>
          <div>
            <label htmlFor="entry-end" className="label">
              End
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
          <p className="min-h-5.5 text-muted tabular-nums sm:col-span-3">{length}</p>
        </div>
      )}
      <div>
        <label htmlFor="entry-note" className="label">
          Note <span className="font-normal text-muted">(optional)</span>
        </label>
        <textarea
          id="entry-note"
          className="field field-note min-h-56!"
          placeholder={NOTE_PLACEHOLDER}
          value={form.note}
          readOnly={isPending}
          onChange={(event) => set("note")(event.target.value)}
          aria-invalid={Boolean(errors.note)}
          aria-describedby={errors.note ? "entry-note-error" : undefined}
        />
        <FieldError id="entry-note-error" message={errors.note} />
      </div>
      <div className="flex flex-wrap justify-end gap-3">
        {mode.kind === "edit" && (
          <button
            type="button"
            className="btn btn-ghost mr-auto"
            onClick={() => void removeEntry(mode.entry).then(onDone).catch(showServerError)}
            disabled={isRemoving}
          >
            {isRemoving ? "Deleting…" : "Delete"}
          </button>
        )}
        <button type="button" className="btn" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={isPending}>
          {isPending ? "Saving…" : submitLabels[mode.kind]}
        </button>
      </div>
    </form>
  );
}
