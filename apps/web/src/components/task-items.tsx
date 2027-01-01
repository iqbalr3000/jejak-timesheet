import type { Task, TaskWithSubtasks } from "@jejak/shared/tasks";
import { type DragEvent, type ReactNode, useEffect, useRef, useState } from "react";

import { useRunningTimer } from "@/lib/queries";
import { STATUS_NAMES } from "@/lib/tasks";

import { DateIcon } from "./icons";
import { useTaskActions } from "./task-actions";
import { AssigneeMenu, DueDateMenu, StatusMenu } from "./task-menus";
import {
  dueLabel,
  Labels,
  PersonAvatar,
  PriorityIcon,
  StatusIcon,
  SubtaskProgress,
  TaskLink,
  TimeSpent,
  usePersonName,
  useToday,
} from "./task-parts";
import { TimerButton, useIsTimerOn } from "./timer-button";

const REFOCUS_WITHIN_MS = 3000;
const REFOCUS_AFTER_LEAVING_MS = 10_000;
const iconButton =
  "relative z-1 inline-flex size-8 flex-none cursor-pointer items-center justify-center rounded-lg hover:bg-hover pointer-coarse:size-11";

let lastMove = { taskId: "", at: 0 };

function useFocusAfterMove(taskId: string) {
  const holder = useRef<HTMLSpanElement>(null);

  // A moved task is drawn again in its new column, which drops the focus to the page.
  useEffect(() => {
    const wasJustMoved = lastMove.taskId === taskId && Date.now() - lastMove.at < REFOCUS_WITHIN_MS;

    if (wasJustMoved && document.activeElement === document.body) {
      holder.current?.querySelector("button")?.focus();
    }
  }, [taskId]);

  return holder;
}

export function useFocusAfterLeaving(taskIds: string[]) {
  const list = useRef<HTMLDivElement>(null);
  const before = useRef(taskIds);

  useEffect(() => {
    const position = before.current.indexOf(lastMove.taskId);
    const wasOwnMove = Date.now() - lastMove.at < REFOCUS_AFTER_LEAVING_MS;
    const hasLeft = wasOwnMove && position >= 0 && !taskIds.includes(lastMove.taskId);
    before.current = taskIds;

    if (hasLeft && document.activeElement === document.body) {
      const rows = list.current?.querySelectorAll("li") ?? [];
      const nearest = rows[Math.min(position, rows.length - 1)]?.querySelector("button");
      (nearest ?? list.current)?.focus();
    }
  }, [taskIds]);

  return list;
}

function StatusButton({ task }: { task: Task }) {
  const { changeStatus } = useTaskActions();
  const holder = useFocusAfterMove(task.id);

  const move = (status: Task["status"]) => {
    lastMove = { taskId: task.id, at: Date.now() };
    changeStatus(task, status);
  };

  return (
    <span ref={holder} className="contents">
      <StatusMenu name={task.key} value={task.status} onPick={move} className={iconButton}>
        <StatusIcon status={task.status} />
      </StatusMenu>
    </span>
  );
}

function AssigneeButton({ task }: { task: Task }) {
  const { assign } = useTaskActions();
  const nameOf = usePersonName();

  return (
    <AssigneeMenu
      name={task.key}
      value={task.assigneeId}
      onPick={(assigneeId) => assign(task, assigneeId)}
      className={iconButton}
    >
      <PersonAvatar name={nameOf(task.assigneeId)} />
    </AssigneeMenu>
  );
}

function DueDateButton({ task, isSubtask }: { task: Task; isSubtask: boolean }) {
  const { setDueDate } = useTaskActions();
  const { text, isOverdue } = dueLabel(task, useToday());
  const shown = task.status === "done" && !isSubtask ? null : text;
  const isQuiet = shown === null && !isSubtask;
  const color = isOverdue ? "font-medium text-danger" : "text-muted";
  const visibility = isQuiet
    ? "opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
    : "";

  return (
    <DueDateMenu
      name={task.key}
      value={task.dueDate}
      onPick={(dueDate) => setDueDate(task, dueDate)}
      className={`relative z-1 inline-flex min-h-8 min-w-8 flex-none cursor-pointer items-center justify-center rounded-lg px-1 text-sm whitespace-nowrap hover:bg-hover pointer-coarse:min-h-11 pointer-coarse:min-w-11 ${color} ${visibility}`}
    >
      {shown ?? <DateIcon />}
    </DueDateMenu>
  );
}

type TaskRowProps = {
  task: Task;
  isSelected?: boolean;
  isChild?: boolean;
  isInTask?: boolean;
  showsParent?: boolean;
  hidesAssignee?: boolean;
  fold?: ReactNode;
};

export function TaskRow({
  task,
  isSelected = false,
  isChild = false,
  isInTask = false,
  showsParent = false,
  hidesAssignee = false,
  fold,
}: TaskRowProps) {
  const isTimerOn = useIsTimerOn(task.id);
  const isHighlighted = isTimerOn || isSelected;

  return (
    <li
      className={`group @container relative flex min-h-10.5 flex-wrap items-center gap-x-1.5 border-b border-line px-1 py-0.5 sm:flex-nowrap sm:gap-x-2 ${isHighlighted ? "bg-accent-soft" : "hover:bg-surface"} ${isChild ? "pl-7 sm:pl-16" : ""}`}
    >
      {fold}
      <StatusButton task={task} />
      <span className="flex min-w-0 gap-x-2 max-sm:min-w-28 max-sm:flex-1 max-sm:flex-col max-sm:py-1.5 sm:items-center">
        <span className="text-sm whitespace-nowrap text-muted tabular-nums sm:min-w-17 sm:flex-none">
          {task.key}
        </span>
        <span className="flex min-w-0 items-center gap-x-2 max-sm:flex-wrap">
          <span className="flex min-w-0 items-center gap-x-2">
            <PriorityIcon priority={task.priority} />
            <TaskLink
              taskKey={task.key}
              className={`min-w-0 font-medium after:absolute after:inset-0 max-sm:wrap-anywhere sm:truncate ${task.status === "done" ? "text-muted line-through" : ""}`}
            >
              {task.title}
            </TaskLink>
          </span>
          {showsParent && task.parent && (
            <span className="min-w-0 shrink-2 truncate text-muted @max-xl:hidden">
              in {task.parent.title}
            </span>
          )}
          <SubtaskProgress task={task} />
        </span>
      </span>
      <span className="ml-auto flex flex-none items-center gap-1 sm:gap-2">
        <span className="flex gap-1.5 @max-2xl:hidden">
          <Labels labels={task.labels.slice(0, 3)} />
        </span>
        <DueDateButton task={task} isSubtask={isInTask} />
        <span className="w-16 text-right max-sm:hidden">
          <TimeSpent minutes={task.totalMinutes} />
        </span>
        {!hidesAssignee && <AssigneeButton task={task} />}
        <TimerButton task={task} />
      </span>
    </li>
  );
}

type TaskCardProps = {
  task: TaskWithSubtasks;
  isSelected: boolean;
  onDrag: (task: Task | null) => void;
};

export function TaskCard({ task, isSelected, onDrag }: TaskCardProps) {
  const runningTaskId = useRunningTimer().data?.taskId;
  const isWorkedOn = [task, ...task.subtasks].some(({ id }) => id === runningTaskId);
  const [isDragged, setIsDragged] = useState(false);
  const border = isWorkedOn || isSelected ? "border-accent" : "border-line hover:border-field-line";

  const startDrag = (event: DragEvent) => {
    event.dataTransfer.effectAllowed = "move";
    event.dataTransfer.setData("text/plain", task.key);
    setIsDragged(true);
    onDrag(task);
  };

  const endDrag = () => {
    setIsDragged(false);
    onDrag(null);
  };

  return (
    <li
      draggable
      onDragStart={startDrag}
      onDragEnd={endDrag}
      aria-label={`${task.key} ${task.title}, ${STATUS_NAMES[task.status]}`}
      className={`group relative grid gap-1.5 rounded-card border pt-1.5 pr-2 pb-1.5 pl-3 ${border} ${isWorkedOn ? "bg-accent-soft" : "bg-bg"} ${isDragged ? "opacity-40" : ""}`}
    >
      <div className="flex items-center gap-2">
        <span className="text-sm text-muted tabular-nums">{task.key}</span>
        <PriorityIcon priority={task.priority} />
        <span className="flex-1" />
        <DueDateButton task={task} isSubtask={false} />
      </div>
      <TaskLink
        taskKey={task.key}
        className="pr-1 font-medium wrap-anywhere after:absolute after:inset-0"
      >
        {task.title}
      </TaskLink>
      {(task.labels.length > 0 || task.subtaskCount > 0) && (
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1.5">
          <SubtaskProgress task={task} />
          <Labels labels={task.labels} />
        </div>
      )}
      <div className="flex items-center gap-2">
        <StatusButton task={task} />
        <TimeSpent minutes={task.totalMinutes} />
        <span className="flex-1" />
        <AssigneeButton task={task} />
        <TimerButton task={task} />
      </div>
    </li>
  );
}
