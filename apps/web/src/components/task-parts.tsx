import type { TaskStatus } from "@jejak/shared/task-status";
import type { Task } from "@jejak/shared/tasks";
import { formatDuration } from "@jejak/shared/time";
import { Link } from "@tanstack/react-router";
import type { MouseEvent, ReactNode } from "react";

import { usePeople } from "@/lib/account-queries";
import { dayMonth, todayIn } from "@/lib/dates";
import { useOpenTask } from "@/lib/open-task";
import { useSettings } from "@/lib/queries";
import { PRIORITY_NAMES } from "@/lib/tasks";

import { Avatar } from "./avatar";
import { PersonIcon, UrgentIcon } from "./icons";

const statusColors: Record<TaskStatus, string> = {
  todo: "text-muted",
  in_progress: "text-warn",
  in_review: "text-accent",
  done: "text-done",
};

export function StatusIcon({ status }: { status: TaskStatus }) {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden="true"
      className={`flex-none ${statusColors[status]}`}
    >
      <circle cx="12" cy="12" r="9" fill={status === "done" ? "currentColor" : "none"} />
      {status === "in_progress" && <path d="M12 7a5 5 0 010 10z" fill="currentColor" />}
      {status === "in_review" && <path d="M12 7a5 5 0 11-5 5h5z" fill="currentColor" />}
      {status === "done" && <path d="M7.5 12.5l3 3 6-7" stroke="var(--bg)" strokeWidth="2.4" />}
    </svg>
  );
}

export function PriorityIcon({ priority }: { priority: number }) {
  if (priority === 0) {
    return null;
  }

  const name = `${PRIORITY_NAMES[priority]} priority`;

  return (
    <span role="img" aria-label={name} title={name} className="inline-flex flex-none">
      {priority === 4 ? (
        <span className="text-danger">
          <UrgentIcon />
        </span>
      ) : (
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
          {[1, 2, 3].map((bar) => (
            <rect
              key={bar}
              x={bar * 6 - 3}
              y={18 - bar * 4}
              width="4"
              height={bar * 4 + 2}
              rx="1"
              fill={bar <= priority ? "var(--ink)" : "var(--line)"}
            />
          ))}
        </svg>
      )}
    </span>
  );
}

export function PersonAvatar({ name }: { name: string | null }) {
  if (name !== null) {
    return <Avatar name={name} />;
  }

  return (
    <span className="inline-flex size-6 flex-none items-center justify-center rounded-full border border-dashed border-field-line text-muted">
      <PersonIcon />
    </span>
  );
}

export function usePersonName(): (id: string | null) => string | null {
  const people = usePeople().data ?? [];

  return (id) => {
    const person = people.find((item) => item.id === id);
    return person ? person.name || person.email || "Someone" : null;
  };
}

export function useToday(): string {
  const timeZone = useSettings().data?.timezone;
  return todayIn(timeZone ?? "UTC");
}

export function SubtaskProgress({ task }: { task: Task }) {
  if (task.subtaskCount === 0) {
    return null;
  }

  const label = `${task.doneSubtaskCount} of ${task.subtaskCount} subtasks done`;

  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className="inline-flex flex-none items-center gap-1.5 text-sm text-muted tabular-nums"
    >
      <span className="block h-1 w-8.5 overflow-hidden rounded-full bg-line">
        <span
          className="block h-full bg-done"
          style={{ width: `${(task.doneSubtaskCount / task.subtaskCount) * 100}%` }}
        />
      </span>
      {task.doneSubtaskCount}/{task.subtaskCount}
    </span>
  );
}

export function dueLabel(task: Pick<Task, "dueDate" | "status">, today: string) {
  if (!task.dueDate) {
    return { text: null, isOverdue: false };
  }

  const isOverdue = task.status !== "done" && task.dueDate < today;
  const date = task.dueDate === today ? "Today" : dayMonth(task.dueDate);

  return { text: isOverdue ? `Overdue, ${date}` : date, isOverdue };
}

export function TimeSpent({ minutes }: { minutes: number }) {
  return minutes === 0 ? null : (
    <span title="Time spent" className="flex-none text-sm text-muted tabular-nums">
      {formatDuration(minutes)}
    </span>
  );
}

export function Labels({ labels }: { labels: string[] }) {
  return labels.map((label) => (
    <span key={label} className="chip max-w-40 truncate text-muted">
      {label}
    </span>
  ));
}

type TaskLinkProps = {
  taskKey: string;
  title?: string;
  className?: string;
  onOpen?: () => void;
  onFollow?: () => void;
  children: ReactNode;
};

export function TaskLink({
  taskKey,
  title,
  className = "",
  onOpen,
  onFollow,
  children,
}: TaskLinkProps) {
  const openTask = useOpenTask();

  const open = (event: MouseEvent) => {
    const opensElsewhere = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
    onFollow?.();

    if (!opensElsewhere) {
      event.preventDefault();
      onOpen?.();
      openTask(taskKey);
    }
  };

  return (
    <Link
      to="/tasks/$ref"
      params={{ ref: taskKey }}
      title={title}
      onClick={open}
      draggable={false}
      className={className}
    >
      {children}
    </Link>
  );
}
