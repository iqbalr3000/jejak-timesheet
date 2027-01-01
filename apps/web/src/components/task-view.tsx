import { titleInput } from "@jejak/shared/entries";
import { MAX_DESCRIPTION_LENGTH, MAX_NEW_SUBTASKS, type TaskDetail } from "@jejak/shared/tasks";
import { formatDuration } from "@jejak/shared/time";
import { type ClipboardEvent, type FormEvent, useState } from "react";

import { errorMessage } from "@/lib/api";
import { useFlash } from "@/lib/hooks";
import { useOpenTask } from "@/lib/open-task";
import { useEntries, useSettings } from "@/lib/queries";
import { useCreateSubtasks, useDeleteTask, usePatchTask, useUndoCreate } from "@/lib/task-queries";
import { countSubtasks, titlesFromPaste } from "@/lib/tasks";
import { dropText, keepText, unsavedText } from "@/lib/unsaved-text";

import { ConfirmDialog } from "./confirm-dialog";
import { type DialogMode, EntryDialog } from "./entry-dialog";
import { NoteLinks } from "./entry-note";
import { FieldError } from "./field-error";
import { CheckIcon, MoreIcon, PlusIcon } from "./icons";
import { Menu, MenuItem } from "./menu";
import { SavedField } from "./saved-field";
import { TaskActivity } from "./task-activity";
import { TaskRow } from "./task-items";
import { PersonAvatar, SubtaskProgress, TaskLink, usePersonName, useToday } from "./task-parts";
import { TaskProperties } from "./task-properties";
import { TimerButton } from "./timer-button";
import { useToast } from "./toast";
import { useUndoable } from "./undo";

const SAVED_SHOWN_MS = 2500;

export function TaskView({ task, isPage }: { task: TaskDetail; isPage: boolean }) {
  const isParent = task.parent === null;
  const [isSaved, showSaved] = useFlash(SAVED_SHOWN_MS);

  const properties = (
    <div>
      <TaskProperties task={task} onSaved={showSaved} />
      <TaskTime task={task} />
    </div>
  );

  const heading = (
    <div>
      <p className="mb-0.5 text-sm text-muted tabular-nums">
        {task.parent && (
          <>
            <TaskLink taskKey={task.parent.key} className="hover:text-ink hover:underline">
              {`${task.parent.key} ${task.parent.title}`}
            </TaskLink>
            {" / "}
          </>
        )}
        {task.key}
        <span role="status" className="ml-2 inline-flex items-center gap-1 align-middle text-done">
          {isSaved && (
            <>
              <CheckIcon />
              Saved
            </>
          )}
        </span>
      </p>
      <TaskTitle task={task} onSaved={showSaved} />
      <TaskDescription task={task} onSaved={showSaved} />
    </div>
  );

  if (!isPage) {
    return (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-5">
        {heading}
        <div className="border-y border-line py-2.5">{properties}</div>
        {isParent && <Subtasks task={task} />}
        <TaskActivity task={task} />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-x-10 gap-y-6 desk:grid-cols-[minmax(0,1fr)_260px]">
      <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-6">
        {heading}
        {isParent && <Subtasks task={task} />}
        <TaskActivity task={task} />
      </div>
      {properties}
    </div>
  );
}

type EditedProps = { task: TaskDetail; onSaved: () => void };

function TaskTitle({ task, onSaved }: EditedProps) {
  const patchTask = usePatchTask();

  return (
    <SavedField
      id={`title-${task.id}`}
      label="Title"
      name={`The title of ${task.key}`}
      className="-ml-2 px-2 py-1 text-xl font-semibold"
      value={task.title}
      onSave={(title, expected) =>
        patchTask.mutateAsync({ task, patch: { title, expected: { title: expected } } })
      }
      onSaved={onSaved}
      validate={(title) =>
        titleInput.safeParse(title).success ? undefined : "Use 1 to 200 characters."
      }
    />
  );
}

function TaskDescription({ task, onSaved }: EditedProps) {
  const patchTask = usePatchTask();

  return (
    <>
      <SavedField
        id={`description-${task.id}`}
        label="Description"
        name={`The description of ${task.key}`}
        isMultiline
        className="-ml-2 px-2 py-1.5 leading-relaxed"
        placeholder="Add a description"
        value={task.description}
        onSave={(description, expected) =>
          patchTask.mutateAsync({
            task,
            patch: { description, expected: { description: expected } },
          })
        }
        onSaved={onSaved}
        validate={(description) =>
          description.trim().length > MAX_DESCRIPTION_LENGTH
            ? `Use at most ${MAX_DESCRIPTION_LENGTH} characters.`
            : undefined
        }
      />
      <NoteLinks note={task.description} />
    </>
  );
}

function TaskTime({ task }: { task: TaskDetail }) {
  const settings = useSettings().data;
  const today = useToday();
  const entries = useEntries({ from: today, to: today }).data;
  const nameOf = usePersonName();
  const [dialog, setDialog] = useState<DialogMode | null>(null);
  const hasSubtasks = task.subtaskCount > 0;
  const onSubtasks = task.totalMinutes - task.trackedMinutes;
  const isOwner = settings?.role === "owner";

  return (
    <div className="mt-2.5 grid grid-cols-[minmax(0,1fr)] gap-1.5">
      <p className="flex justify-between gap-2">
        <span className="text-muted">Time spent{hasSubtasks && ", with subtasks"}</span>
        <span className="font-semibold tabular-nums">{formatDuration(task.totalMinutes)}</span>
      </p>
      {task.minutesByPerson.map(({ userId, minutes }) => (
        <p key={userId} className="flex items-center gap-2">
          <PersonAvatar name={nameOf(userId)} />
          <span className="min-w-0 flex-1 truncate">
            {isOwner ? (nameOf(userId) ?? "Someone") : "You"}
          </span>
          <span className="tabular-nums">{formatDuration(minutes)}</span>
        </p>
      ))}
      {onSubtasks > 0 && (
        <p className="text-sm text-muted">{formatDuration(onSubtasks)} of this is on subtasks</p>
      )}
      <TimerButton task={task} hasText />
      <button
        type="button"
        className="btn btn-ghost"
        onClick={() => setDialog({ kind: "add", date: today, entries, task })}
      >
        <PlusIcon />
        Add time by hand
      </button>
      {settings && (
        <EntryDialog mode={dialog} timeZone={settings.timezone} onClose={() => setDialog(null)} />
      )}
    </div>
  );
}

function Subtasks({ task }: { task: TaskDetail }) {
  return (
    <section aria-labelledby={`subtasks-${task.id}`}>
      <div className="mb-1.5 flex items-center gap-2.5">
        <h2 id={`subtasks-${task.id}`}>Subtasks</h2>
        <SubtaskProgress task={task} />
      </div>
      {task.subtasks.length > 0 && (
        <ul>
          {task.subtasks.map((subtask) => (
            <TaskRow key={subtask.id} task={subtask} isInTask />
          ))}
        </ul>
      )}
      <NewSubtaskForm task={task} />
    </section>
  );
}

function NewSubtaskForm({ task }: { task: TaskDetail }) {
  const id = `new-subtask-${task.id}`;
  const [title, setTitle] = useState(() => unsavedText(id) ?? "");
  const [error, setError] = useState<string>();
  const create = useCreateSubtasks();
  const undoCreate = useUndoCreate();
  const openTask = useOpenTask();
  const undoable = useUndoable();
  const toast = useToast();

  const type = (text: string) => {
    setTitle(text);

    if (text === "") {
      dropText(id);
    } else {
      keepText(id, text);
    }
  };

  const add = async (titles: string[]): Promise<boolean> => {
    if (titles.length > MAX_NEW_SUBTASKS) {
      setError(`Paste at most ${MAX_NEW_SUBTASKS} at a time.`);
      return false;
    }

    if (titles.some((item) => !titleInput.safeParse(item).success)) {
      setError("Use 1 to 200 characters for each subtask.");
      return false;
    }

    setError(undefined);

    try {
      const created = await create.mutateAsync({ parentId: task.id, titles });
      const [first] = created.subtasks;

      if (first && created.subtasks.length === 1) {
        toast({
          message: `Added ${first.key}`,
          action: { label: "Add details", run: () => openTask(first.key) },
        });
      } else {
        toast({
          message: `Added ${countSubtasks(created.subtasks.length)}`,
          undo: undoable(() =>
            undoCreate.mutateAsync({
              ids: created.subtasks.map((subtask) => subtask.id),
              changed: created.changed,
            }),
          ),
        });
      }

      return true;
    } catch (failure) {
      setError(errorMessage(failure));
      return false;
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();

    if (title.trim() === "") {
      return;
    }

    type("");
    const isAdded = await add([title.trim()]);

    if (!isAdded && !unsavedText(id)) {
      type(title);
    }
  };

  const paste = (event: ClipboardEvent) => {
    const titles = titlesFromPaste(event.clipboardData.getData("text"));

    if (titles.length > 1) {
      event.preventDefault();
      void add(titles);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="mt-2.5">
      <div className="flex gap-2">
        <input
          className="field"
          aria-label="New subtask"
          placeholder="Add a subtask and press Enter, or paste a list"
          autoComplete="off"
          value={title}
          onChange={(event) => type(event.target.value)}
          onPaste={paste}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : undefined}
        />
        <button type="submit" className="btn">
          {create.isPending ? "Adding…" : "Add"}
        </button>
      </div>
      <FieldError id={`${id}-error`} message={error} />
    </form>
  );
}

type TaskMenuProps = { task: TaskDetail; onDeleted: () => void };

export function TaskMenu({ task, onDeleted }: TaskMenuProps) {
  const settings = useSettings().data;
  const [isDeleting, setIsDeleting] = useState(false);
  const remove = useDeleteTask();
  const toast = useToast();
  const canDelete = settings?.role === "owner" || settings?.id === task.createdBy;
  const subtasks = countSubtasks(task.subtaskCount);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/tasks/${task.key}`);
      toast({ message: "Link copied" });
    } catch {
      toast({ message: "Couldn't copy the link. Copy it from the address bar instead." });
    }
  };

  const confirmDelete = () =>
    remove
      .mutateAsync(task)
      .then(() => {
        toast({ message: `Deleted ${task.key}` });
        onDeleted();
      })
      .catch(() => undefined);

  return (
    <>
      <Menu
        label={`More actions for ${task.key}`}
        title="More actions"
        trigger={<MoreIcon />}
        className="btn btn-ghost btn-icon"
      >
        <MenuItem onSelect={() => void copyLink()}>Copy link</MenuItem>
        {canDelete && (
          <MenuItem isDanger onSelect={() => setIsDeleting(true)}>
            Delete
          </MenuItem>
        )}
      </Menu>
      <ConfirmDialog
        isOpen={isDeleting}
        title={`Delete ${task.key}${task.subtaskCount > 0 ? ` and its ${subtasks}` : ""}?`}
        confirmLabel="Delete"
        pendingLabel="Deleting…"
        isPending={remove.isPending}
        error={remove.error ? errorMessage(remove.error) : undefined}
        onConfirm={() => void confirmDelete()}
        onClose={() => setIsDeleting(false)}
      >
        {task.totalMinutes > 0
          ? `The ${formatDuration(task.totalMinutes)} tracked on it stays in the timesheet and in reports.`
          : "No time was tracked on it."}{" "}
        This can't be undone.
      </ConfirmDialog>
    </>
  );
}
