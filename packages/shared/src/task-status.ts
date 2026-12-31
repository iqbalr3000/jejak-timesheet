import { z } from "zod";

export const TASK_STATUSES = ["todo", "in_progress", "in_review", "done"] as const;

export const taskStatusSchema = z.enum(TASK_STATUSES);
export type TaskStatus = z.infer<typeof taskStatusSchema>;

export const statusChangeSchema = z.object({
  id: z.uuid(),
  from: taskStatusSchema,
  to: taskStatusSchema,
  finishedAt: z.iso
    .datetime({ offset: true })
    .refine((time) => Date.parse(time) >= 0, "Use a time after 1970")
    .optional(),
});
export type StatusChange = z.infer<typeof statusChangeSchema>;

type TaskState = { id: string; status: TaskStatus; finishedAt?: Date | null };

export type TaskFamily<State extends TaskState = TaskState> = {
  task: State;
  parent: State | null;
  subtasks: State[];
};

function changeOf(task: TaskState, to: TaskStatus): StatusChange[] {
  if (task.status === to) {
    return [];
  }

  const finishedAt = task.finishedAt?.toISOString();

  return [{ id: task.id, from: task.status, to, ...(finishedAt && { finishedAt }) }];
}

export function openSubtasks<State extends TaskState>(family: TaskFamily<State>): State[] {
  return family.subtasks.filter((subtask) => subtask.status !== "done");
}

function parentFollows(parent: TaskState | null, subtaskStatus: TaskStatus): StatusChange[] {
  if (!parent || subtaskStatus === "done") {
    return [];
  }

  const startsParent = parent.status === "todo" && subtaskStatus !== "todo";
  const reopensParent = parent.status === "done";

  return startsParent || reopensParent ? changeOf(parent, "in_progress") : [];
}

export function moveTask(family: TaskFamily, to: TaskStatus): StatusChange[] {
  const { task, parent } = family;
  const moved = changeOf(task, to);

  if (moved.length === 0) {
    return [];
  }

  const closed = to === "done" ? openSubtasks(family).flatMap((item) => changeOf(item, to)) : [];

  return [...moved, ...closed, ...parentFollows(parent, to)];
}

export function startTask(family: TaskFamily): StatusChange[] {
  if (family.task.status === "todo") {
    return moveTask(family, "in_progress");
  }

  return family.parent?.status === "todo" ? changeOf(family.parent, "in_progress") : [];
}

export function addSubtasks(parent: TaskState): StatusChange[] {
  return parent.status === "done" ? changeOf(parent, "in_progress") : [];
}
