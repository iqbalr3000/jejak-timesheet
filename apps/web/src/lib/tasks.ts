import type { TaskStatus } from "@jejak/shared/task-status";
import type { Task, TaskWithSubtasks } from "@jejak/shared/tasks";
import { addDays, isoWeekday } from "@jejak/shared/time";

export const STATUS_NAMES: Record<TaskStatus, string> = {
  todo: "To do",
  in_progress: "In progress",
  in_review: "In review",
  done: "Done",
};

export const PRIORITY_NAMES = ["No priority", "Low", "Medium", "High", "Urgent"];

export const UNASSIGNED = "none";

const STARTER_LABELS = ["Frontend", "Backend", "Design", "Bug"];
const NO_DATE = "9999-12-31";
const LIST_MARK = /^\s*(?:(?:[-*•]|\d+[.)])\s+)?(?:\[[ x]\]\s+)?/i;

export function countSubtasks(count: number): string {
  return `${count} ${count === 1 ? "subtask" : "subtasks"}`;
}

export type TaskFilters = { assignee?: string; label?: string; priority?: number };

function matchesFilters(task: Task, { assignee, label, priority }: TaskFilters): boolean {
  const wantedAssignee = assignee === UNASSIGNED ? null : assignee;

  return (
    (assignee === undefined || task.assigneeId === wantedAssignee) &&
    (label === undefined || task.labels.includes(label)) &&
    (priority === undefined || task.priority === priority)
  );
}

export function filterTasks(tasks: TaskWithSubtasks[], filters: TaskFilters): TaskWithSubtasks[] {
  return tasks.filter((task) =>
    [task, ...task.subtasks].some((candidate) => matchesFilters(candidate, filters)),
  );
}

export function byUrgency(a: Task, b: Task): number {
  return (
    b.priority - a.priority ||
    (a.dueDate ?? NO_DATE).localeCompare(b.dueDate ?? NO_DATE) ||
    b.createdAt.localeCompare(a.createdAt)
  );
}

function byDueDate(a: Task, b: Task): number {
  return (a.dueDate ?? NO_DATE).localeCompare(b.dueDate ?? NO_DATE) || byUrgency(a, b);
}

export type WorkGroup = { name: string; tasks: Task[] };

export function groupByDueDate(tasks: Task[], today: string): WorkGroup[] {
  const nextWeek = addDays(today, 7);
  const groupOf = ({ dueDate }: Task): string => {
    if (!dueDate) {
      return "No date";
    }

    if (dueDate < today) {
      return "Overdue";
    }

    if (dueDate === today) {
      return "Today";
    }

    return dueDate <= nextWeek ? "Next 7 days" : "Later";
  };

  return ["Overdue", "Today", "Next 7 days", "Later", "No date"]
    .map((name) => ({
      name,
      tasks: tasks.filter((task) => groupOf(task) === name).sort(byDueDate),
    }))
    .filter((group) => group.tasks.length > 0);
}

export function dueDateChoices(today: string): { label: string; date: string }[] {
  const nextMonday = addDays(today, 8 - isoWeekday(today));

  return [
    { label: "Today", date: today },
    { label: "Tomorrow", date: addDays(today, 1) },
    { label: "Next Monday", date: nextMonday },
    { label: "Next Friday", date: addDays(nextMonday, 4) },
  ];
}

export function titlesFromPaste(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.replace(LIST_MARK, "").trim())
    .filter((line) => line !== "");
}

export function labelChoices(inUse: string[]): string[] {
  const known = new Set(inUse.map((label) => label.toLowerCase()));

  return [...inUse, ...STARTER_LABELS.filter((label) => !known.has(label.toLowerCase()))].sort(
    (a, b) => a.localeCompare(b),
  );
}

export function withLabel(labels: string[], typed: string, choices: string[]): string[] {
  const label = typed.trim();
  const isSame = (other: string) => other.toLowerCase() === label.toLowerCase();

  if (label === "" || labels.some(isSame)) {
    return labels;
  }

  return [...labels, choices.find(isSame) ?? label];
}

export function changeTaskInList<Listed extends TaskWithSubtasks>(
  tasks: Listed[],
  id: string,
  patch: Partial<Task>,
): Listed[] {
  return tasks.map((task) => ({
    ...task,
    ...(task.id === id && patch),
    subtasks: task.subtasks.map((subtask) =>
      subtask.id === id ? { ...subtask, ...patch } : subtask,
    ),
  }));
}
