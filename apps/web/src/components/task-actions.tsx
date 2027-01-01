import type { TaskStatus } from "@jejak/shared/task-status";
import {
  type OpenSubtask,
  openSubtasksDetailsSchema,
  type PatchTaskResponse,
  type Task,
} from "@jejak/shared/tasks";
import { createContext, type ReactNode, useContext, useState } from "react";

import { usePeople } from "@/lib/account-queries";
import { ApiError, errorMessage } from "@/lib/api";
import { dayMonth } from "@/lib/dates";
import { fetchTask, type TaskPatch, usePatchTask, useUndoStatus } from "@/lib/task-queries";
import { STATUS_NAMES } from "@/lib/tasks";

import { Modal } from "./modal";
import { StatusIcon, usePersonName } from "./task-parts";
import { useTimerActions } from "./timer-actions";
import { useToast } from "./toast";
import { useUndoable } from "./undo";

const TITLE_ID = "close-subtasks-title";

type TaskName = Pick<Task, "id" | "key" | "title">;
type Closing = { task: TaskName; open: OpenSubtask[] };

type TaskActions = {
  changeStatus: (task: Task, status: TaskStatus) => void;
  assign: (task: Task, assigneeId: string | null) => void;
  setDueDate: (task: Task, dueDate: string | null) => void;
  setPriority: (task: Task, priority: number) => void;
  setLabels: (task: Task, labels: string[]) => void;
  start: (task: Task) => void;
  isStarting: boolean;
};

const TaskActionsContext = createContext<TaskActions | null>(null);

function openSubtasksOf(error: unknown): OpenSubtask[] | null {
  const details = error instanceof ApiError ? error.details : undefined;
  return openSubtasksDetailsSchema.safeParse(details).data?.openSubtasks ?? null;
}

async function parentReadyToClose({ task }: PatchTaskResponse): Promise<Task | null> {
  if (task.status !== "done" || !task.parent) {
    return null;
  }

  const parent = await fetchTask(task.parent.key);
  const isReady = parent.status !== "done" && parent.doneSubtaskCount === parent.subtaskCount;

  return isReady ? parent : null;
}

export function TaskActionsProvider({ children }: { children: ReactNode }) {
  const patchTask = usePatchTask();
  const undoStatus = useUndoStatus();
  const { startTimer, isStarting } = useTimerActions();
  const nameOf = usePersonName();
  const people = usePeople().data ?? [];
  const undoable = useUndoable();
  const toast = useToast();
  const [closing, setClosing] = useState<Closing | null>(null);

  const explain = (task: TaskName) => (error: unknown) =>
    toast({ message: `${task.key} wasn't changed. ${errorMessage(error)}` });

  const announceMove = async (task: TaskName, saved: PatchTaskResponse) => {
    const { changed, stopped } = saved;

    if (changed.length === 0) {
      return;
    }

    const undo = undoable(() => undoStatus.mutateAsync({ changed, resumeEntryId: stopped?.id }));
    const message = `Moved ${task.key} to ${STATUS_NAMES[saved.task.status]}${stopped ? " and stopped its timer" : ""}`;
    toast({ message, undo });

    // Only an offer on top of a move that is already saved, so a failed lookup changes nothing.
    const parent = await parentReadyToClose(saved).catch(() => null);

    if (parent) {
      toast({
        message: `${message}. All subtasks of ${parent.key} are done.`,
        action: { label: `Close ${parent.key}`, run: () => changeStatus(parent, "done") },
        undo,
      });
    }
  };

  const changeStatus = (task: Task, status: TaskStatus) => {
    if (task.status === status) {
      return;
    }

    patchTask
      .mutateAsync({ task, patch: { status } })
      .then((saved) => announceMove(task, saved))
      .catch((error: unknown) => {
        const open = openSubtasksOf(error);

        if (open) {
          setClosing({ task, open });
        } else {
          explain(task)(error);
        }
      });
  };

  const change = (
    task: Task,
    patch: Pick<TaskPatch, "assigneeId" | "dueDate">,
    message: string,
    undoOf: (replaced: PatchTaskResponse["replaced"]) => TaskPatch | null,
  ) =>
    void patchTask
      .mutateAsync({ task, patch })
      .then(({ replaced }) => {
        const before = undoOf(replaced);
        const putBack = () =>
          patchTask.mutateAsync({ task, patch: { ...before, expected: patch } });
        toast({
          message,
          undo: before ? () => void putBack().catch(explain(task)) : undefined,
        });
      })
      .catch(explain(task));

  const assign = (task: Task, assigneeId: string | null) => {
    if (task.assigneeId !== assigneeId) {
      const name = nameOf(assigneeId);
      const message = name ? `${task.key} assigned to ${name}` : `${task.key} is unassigned`;
      change(task, { assigneeId }, message, (replaced) => {
        const previous = people.find((person) => person.id === replaced.assigneeId);
        const canGoBack = previous?.isActive !== false && replaced.assigneeId !== assigneeId;
        return canGoBack ? { assigneeId: replaced.assigneeId } : null;
      });
    }
  };

  const setDueDate = (task: Task, dueDate: string | null) => {
    if (task.dueDate !== dueDate) {
      const message = dueDate
        ? `${task.key} is due ${dayMonth(dueDate)}`
        : `${task.key} has no due date`;
      change(task, { dueDate }, message, (replaced) =>
        replaced.dueDate === dueDate ? null : { dueDate: replaced.dueDate },
      );
    }
  };

  const save = (task: Task, patch: TaskPatch) =>
    void patchTask.mutateAsync({ task, patch }).catch(explain(task));

  const start = (task: Task) =>
    void startTimer({ taskId: task.id, note: "" }).catch((error: unknown) =>
      toast({ message: errorMessage(error) }),
    );

  return (
    <TaskActionsContext
      value={{
        changeStatus,
        assign,
        setDueDate,
        setPriority: (task, priority) => save(task, { priority }),
        setLabels: (task, labels) => save(task, { labels }),
        start,
        isStarting,
      }}
    >
      {children}
      <Modal
        titleId={TITLE_ID}
        isOpen={closing !== null}
        onClose={() => setClosing(null)}
        closesOnBackdrop
      >
        {closing && (
          <CloseSubtasks
            closing={closing}
            onDone={() => setClosing(null)}
            onClosed={(saved) => void announceMove(closing.task, saved)}
          />
        )}
      </Modal>
    </TaskActionsContext>
  );
}

type CloseSubtasksProps = {
  closing: Closing;
  onDone: () => void;
  onClosed: (saved: PatchTaskResponse) => void;
};

function CloseSubtasks({ closing: { task, open }, onDone, onClosed }: CloseSubtasksProps) {
  const patchTask = usePatchTask();
  const toast = useToast();

  const closeAll = () =>
    patchTask
      .mutateAsync({ task, patch: { status: "done", closeSubtasks: true } })
      .then((saved) => {
        onDone();
        onClosed(saved);
      })
      .catch((error: unknown) => {
        onDone();
        toast({ message: `${task.key} wasn't changed. ${errorMessage(error)}` });
      });

  return (
    <div className="grid gap-4 p-6">
      <h2 id={TITLE_ID} className="text-xl">
        {open.length} {open.length === 1 ? "subtask is" : "subtasks are"} still open
      </h2>
      <p className="wrap-anywhere">
        {task.key} {task.title} can only be done when its subtasks are.
      </p>
      <ul className="grid gap-2">
        {open.map((subtask) => (
          <li key={subtask.id} className="flex items-start gap-2">
            <span className="pt-0.5">
              <StatusIcon status={subtask.status} />
            </span>
            <span className="flex-none text-muted tabular-nums">{subtask.key}</span>
            <span className="min-w-0 wrap-anywhere">{subtask.title}</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap justify-end gap-3">
        <button type="button" className="btn" onClick={onDone}>
          Keep it open
        </button>
        <button
          type="button"
          className="btn btn-primary"
          onClick={closeAll}
          disabled={patchTask.isPending}
        >
          {patchTask.isPending ? "Saving…" : "Mark all as done"}
        </button>
      </div>
    </div>
  );
}

export function useTaskActions(): TaskActions {
  const actions = useContext(TaskActionsContext);

  if (!actions) {
    throw new Error("useTaskActions must be used inside TaskActionsProvider");
  }

  return actions;
}
