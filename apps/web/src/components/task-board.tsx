import { TASK_STATUSES, type TaskStatus } from "@jejak/shared/task-status";
import type { Task, TaskWithSubtasks } from "@jejak/shared/tasks";
import {
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
  useEffect,
  useRef,
  useState,
} from "react";

import { errorMessage } from "@/lib/api";
import { useOpenTask } from "@/lib/open-task";
import { useSettings } from "@/lib/queries";
import { useCreateTask, useUndoCreate } from "@/lib/task-queries";
import { STATUS_NAMES } from "@/lib/tasks";
import { dropText, endSending, keepText, startSending, textNotOnItsWay } from "@/lib/unsaved-text";

import { FieldError } from "./field-error";
import { ChevronDownIcon, ChevronRightIcon, CloseIcon, PlusIcon } from "./icons";
import { useNewTask } from "./new-task";
import { useTaskActions } from "./task-actions";
import { TaskCard, TaskRow } from "./task-items";
import { StatusIcon } from "./task-parts";
import { useToast } from "./toast";
import { useUndoable } from "./undo";

type Props = {
  projectId: string;
  tasks: TaskWithSubtasks[];
  hiddenDoneCount: number;
  showsAllDone: boolean;
  selectedKey: string | undefined;
  isArchived: boolean;
  onShowAllDone: () => void;
};

const addButtonId = (status: TaskStatus) => `add-to-${status}`;

export function TaskBoard(props: Props) {
  const { projectId, tasks, selectedKey, isArchived } = props;
  const { changeStatus } = useTaskActions();
  const [dragged, setDragged] = useState<Task | null>(null);
  const [over, setOver] = useState<TaskStatus | null>(null);
  const [addingTo, setAddingTo] = useState<TaskStatus | null>(null);

  const stopAdding = (status: TaskStatus) => {
    setAddingTo(null);
    document.getElementById(addButtonId(status))?.focus();
  };

  const allowDrop = (event: DragEvent, status: TaskStatus) => {
    if (dragged) {
      event.preventDefault();
      setOver(status);
    }
  };

  const leave = (event: DragEvent) => {
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setOver(null);
    }
  };

  const drop = (event: DragEvent, status: TaskStatus) => {
    if (dragged) {
      event.preventDefault();
      changeStatus(dragged, status);
    }

    setDragged(null);
    setOver(null);
  };

  return (
    <div className="flex min-h-full items-start gap-3">
      {TASK_STATUSES.map((status) => {
        const inColumn = tasks.filter((task) => task.status === status);

        return (
          <section
            key={status}
            aria-label={STATUS_NAMES[status]}
            onDragOver={(event) => allowDrop(event, status)}
            onDragLeave={leave}
            onDrop={(event) => drop(event, status)}
            className={`max-w-85 min-w-0 flex-[1_0_80vw] rounded-card bg-surface p-2 outline-2 sm:flex-[1_0_244px] ${over === status ? "outline-accent" : "outline-transparent"}`}
          >
            <div className="flex min-h-9 items-center gap-1.5 px-1 pb-2">
              <StatusIcon status={status} />
              <h2>{STATUS_NAMES[status]}</h2>
              <span className="flex-1 text-muted tabular-nums">{inColumn.length}</span>
              {!isArchived && (
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  id={addButtonId(status)}
                  aria-label={`Add task to ${STATUS_NAMES[status]}`}
                  onClick={() => setAddingTo(status)}
                >
                  <PlusIcon />
                </button>
              )}
            </div>
            {addingTo === status && (
              <QuickAdd projectId={projectId} status={status} onClose={() => stopAdding(status)} />
            )}
            <ul className="grid min-h-12 grid-cols-[minmax(0,1fr)] gap-2">
              {inColumn.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  isSelected={task.key === selectedKey}
                  onDrag={setDragged}
                />
              ))}
            </ul>
            {status === "done" && <OlderDone {...props} />}
          </section>
        );
      })}
    </div>
  );
}

type OlderDoneProps = Pick<Props, "hiddenDoneCount" | "showsAllDone" | "onShowAllDone">;

function OlderDone({ hiddenDoneCount, showsAllDone, onShowAllDone }: OlderDoneProps) {
  if (hiddenDoneCount === 0) {
    return null;
  }

  if (showsAllDone) {
    return (
      <p className="px-1 pt-2 text-sm text-muted">
        {hiddenDoneCount} older ones aren't shown. Use Search to find them.
      </p>
    );
  }

  return (
    <button type="button" className="btn btn-ghost mt-2 text-muted" onClick={onShowAllDone}>
      Show {hiddenDoneCount} finished earlier
    </button>
  );
}

type QuickAddProps = { projectId: string; status: TaskStatus; onClose: () => void };

function focusOnMount(input: HTMLInputElement | null): void {
  input?.focus();
}

function QuickAdd({ projectId, status, onClose }: QuickAddProps) {
  const draftId = `quick-add-${projectId}-${status}`;
  const [title, setTitle] = useState(() => textNotOnItsWay(draftId) ?? "");
  const [error, setError] = useState<string>();
  const isOnScreen = useRef(true);
  const create = useCreateTask();
  const undoCreate = useUndoCreate();
  const openTask = useOpenTask();
  const undoable = useUndoable();
  const userId = useSettings().data?.id;
  const openNewTask = useNewTask();
  const toast = useToast();

  const type = (text: string) => {
    setTitle(text);
    keepText(draftId, text);
  };

  useEffect(() => {
    isOnScreen.current = true;
    return () => {
      isOnScreen.current = false;
    };
  }, []);

  const close = () => {
    // A title on its way stays kept, in case the server refuses it.
    if (textNotOnItsWay(draftId) !== null) {
      dropText(draftId);
    }

    onClose();
  };

  const add = async (event: FormEvent) => {
    event.preventDefault();

    if (title.trim() === "") {
      return;
    }

    setTitle("");
    setError(undefined);
    startSending(draftId, title);

    try {
      const task = { title, status, assigneeId: userId };
      const added = await create.mutateAsync({ projectId, task });
      dropText(draftId, title);
      toast({
        message: `Added ${added.key}`,
        action: { label: "Open", run: () => openTask(added.key) },
        undo: undoable(() => undoCreate.mutateAsync({ ids: [added.id], changed: [] })),
      });
    } catch (failure) {
      const problem = `“${title}” wasn't added. ${errorMessage(failure)}`;
      setTitle((current) => (current === "" ? title : current));
      setError(problem);

      if (!isOnScreen.current) {
        toast({ message: problem });
      }
    } finally {
      endSending(draftId, title);
    }
  };

  const addDetails = () => {
    const { continuesDraft } = openNewTask({ projectId, title, status });

    if (!continuesDraft) {
      close();
    }
  };

  const closeOnEscape = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    }
  };

  return (
    <form
      onSubmit={(event) => void add(event)}
      className="mb-2 grid gap-2 rounded-card border border-line bg-bg p-2"
    >
      <input
        ref={focusOnMount}
        className="plain-field min-h-9 w-full px-2"
        aria-label={`Title of the new task in ${STATUS_NAMES[status]}`}
        placeholder="What needs to be done?"
        autoComplete="off"
        value={title}
        onChange={(event) => type(event.target.value)}
        onKeyDown={closeOnEscape}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? "quick-add-error" : undefined}
      />
      <FieldError id="quick-add-error" message={error} />
      <div className="flex items-center gap-1">
        <button type="button" className="btn btn-ghost mr-auto px-2" onClick={addDetails}>
          More details
        </button>
        <button type="button" className="btn btn-ghost btn-icon" aria-label="Close" onClick={close}>
          <CloseIcon />
        </button>
        <button type="submit" className="btn btn-primary">
          Add
        </button>
      </div>
    </form>
  );
}

export function TaskList(props: Props) {
  const { tasks, selectedKey } = props;
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());

  const toggle = (id: string) =>
    setUnfolded((current) => {
      const next = new Set(current);

      if (!next.delete(id)) {
        next.add(id);
      }

      return next;
    });

  return (
    <>
      {TASK_STATUSES.map((status) => {
        const inGroup = tasks.filter((task) => task.status === status);

        return inGroup.length === 0 ? null : (
          <section key={status} aria-label={STATUS_NAMES[status]} className="mb-5">
            <h2 className="flex items-center gap-2 rounded-lg bg-surface px-2 py-1.5">
              <StatusIcon status={status} />
              {STATUS_NAMES[status]}
              <span className="font-normal text-muted tabular-nums">{inGroup.length}</span>
            </h2>
            <ul>
              {inGroup.flatMap((task) => [
                <TaskRow
                  key={task.id}
                  task={task}
                  isSelected={task.key === selectedKey}
                  fold={
                    <FoldButton
                      task={task}
                      isOpen={unfolded.has(task.id)}
                      onToggle={() => toggle(task.id)}
                    />
                  }
                />,
                ...(unfolded.has(task.id) ? task.subtasks : []).map((subtask) => (
                  <TaskRow
                    key={subtask.id}
                    task={subtask}
                    isSelected={subtask.key === selectedKey}
                    isChild
                  />
                )),
              ])}
            </ul>
          </section>
        );
      })}
      <OlderDone {...props} />
    </>
  );
}

type FoldButtonProps = { task: Task; isOpen: boolean; onToggle: () => void };

function FoldButton({ task, isOpen, onToggle }: FoldButtonProps) {
  if (task.subtaskCount === 0) {
    return <span className="w-8 flex-none pointer-coarse:w-11" />;
  }

  return (
    <button
      type="button"
      className="relative z-1 inline-flex size-8 flex-none cursor-pointer items-center justify-center rounded-lg hover:bg-hover pointer-coarse:size-11"
      aria-expanded={isOpen}
      aria-label={`Subtasks of ${task.key}`}
      onClick={onToggle}
    >
      {isOpen ? <ChevronDownIcon /> : <ChevronRightIcon />}
    </button>
  );
}
