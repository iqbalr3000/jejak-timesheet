import { taskStatusSchema } from "@jejak/shared/task-status";
import { z } from "zod";

import type { NewTask } from "./task-queries";

const DRAFT_KEY = "jejak.taskDraft";

const subtaskDraftSchema = z.object({
  id: z.string(),
  title: z.string(),
  assigneeId: z.string().nullable().optional(),
  dueDate: z.string().nullable(),
});

const taskDraftSchema = z.object({
  projectId: z.string(),
  title: z.string(),
  description: z.string(),
  status: taskStatusSchema,
  assigneeId: z.string().nullable(),
  dueDate: z.string().nullable(),
  priority: z.number(),
  labels: z.array(z.string()),
  subtasks: z.array(subtaskDraftSchema),
});

export type SubtaskDraft = z.infer<typeof subtaskDraftSchema>;
export type TaskDraft = z.infer<typeof taskDraftSchema>;

export function emptyDraft(projectId: string, assigneeId: string): TaskDraft {
  return {
    projectId,
    title: "",
    description: "",
    status: "todo",
    assigneeId,
    dueDate: null,
    priority: 0,
    labels: [],
    subtasks: [],
  };
}

export function newSubtaskDraft(title = ""): SubtaskDraft {
  return { id: crypto.randomUUID(), title, dueDate: null };
}

export function hasContent({ title, description, subtasks }: TaskDraft): boolean {
  return [title, description, ...subtasks.map((subtask) => subtask.title)].some(
    (text) => text.trim() !== "",
  );
}

export function filledSubtasks({ subtasks }: TaskDraft): SubtaskDraft[] {
  return subtasks.filter((subtask) => subtask.title.trim() !== "");
}

export function pasteSubtasks(
  subtasks: SubtaskDraft[],
  position: number,
  titles: string[],
): SubtaskDraft[] {
  const isRowEmpty = subtasks[position]?.title.trim() === "";
  const start = isRowEmpty ? position : position + 1;

  return subtasks.toSpliced(start, isRowEmpty ? 1 : 0, ...titles.map(newSubtaskDraft));
}

export function toNewTask(draft: TaskDraft): NewTask {
  const { projectId: _projectId, subtasks: _subtasks, ...task } = draft;

  return {
    ...task,
    subtasks: filledSubtasks(draft).map(({ title, assigneeId, dueDate }) => ({
      title,
      assigneeId,
      dueDate,
    })),
  };
}

export function readDraft(userId: string): TaskDraft | null {
  try {
    const stored = localStorage.getItem(`${DRAFT_KEY}.${userId}`);
    return stored ? (taskDraftSchema.safeParse(JSON.parse(stored)).data ?? null) : null;
  } catch {
    return null;
  }
}

export function keepDraft(userId: string, draft: TaskDraft | null): void {
  try {
    if (draft && hasContent(draft)) {
      localStorage.setItem(`${DRAFT_KEY}.${userId}`, JSON.stringify(draft));
    } else {
      localStorage.removeItem(`${DRAFT_KEY}.${userId}`);
    }
  } catch {
    // Storage can be unavailable (private mode); the draft then lasts until the dialog closes.
  }
}
