import { z } from "zod";

import {
  dateInput,
  entrySchema,
  MAX_NOTE_LENGTH,
  MAX_TITLE_LENGTH,
  ticketInput,
  titleInput,
} from "./entries";
import { projectSchema } from "./projects";
import { statusChangeSchema, TASK_STATUSES, taskStatusSchema } from "./task-status";

export const MAX_DESCRIPTION_LENGTH = MAX_NOTE_LENGTH;
export const MAX_LABELS = 10;
export const MAX_LABEL_LENGTH = 30;
export const MAX_NEW_SUBTASKS = 50;
export const RECENTLY_DONE_DAYS = 14;
export const HIGHEST_PRIORITY = 4;
export const MAX_OWN_TASKS = 500;
export const MAX_LABEL_CHOICES = 200;

const descriptionInput = z
  .string()
  .trim()
  .max(MAX_DESCRIPTION_LENGTH, { error: `must be at most ${MAX_DESCRIPTION_LENGTH} characters` });

function withoutRepeats(labels: string[]): string[] {
  const seen = new Map<string, string>();

  for (const label of labels) {
    const key = label.toLowerCase();

    if (!seen.has(key)) {
      seen.set(key, label);
    }
  }

  return [...seen.values()];
}

const labelsInput = z
  .array(
    z
      .string()
      .trim()
      .min(1, { error: "must not be empty" })
      .max(MAX_LABEL_LENGTH, { error: `must be at most ${MAX_LABEL_LENGTH} characters` }),
  )
  .transform(withoutRepeats)
  .refine((labels) => labels.length <= MAX_LABELS, {
    error: `must be at most ${MAX_LABELS} labels`,
  });

const assigneeInput = z.uuid().nullable();
const priorityInput = z.int().min(0).max(HIGHEST_PRIORITY);
const dueDateInput = dateInput.nullable();

const newSubtaskSchema = z
  .object({
    title: titleInput,
    assigneeId: assigneeInput.optional(),
    dueDate: dueDateInput.optional(),
  })
  .strict();

const newSubtasksInput = z.array(newSubtaskSchema).max(MAX_NEW_SUBTASKS, {
  error: `must be at most ${MAX_NEW_SUBTASKS} subtasks`,
});

const taskFields = z.object({
  title: titleInput,
  description: descriptionInput,
  status: taskStatusSchema,
  assigneeId: assigneeInput,
  priority: priorityInput,
  dueDate: dueDateInput,
  labels: labelsInput,
  clientTicket: ticketInput,
});

export const createTaskSchema = taskFields
  .partial()
  .extend({ title: titleInput, subtasks: newSubtasksInput.optional() })
  .strict();

export const createSubtasksSchema = z
  .object({ subtasks: newSubtasksInput.min(1, { error: "add at least one" }) })
  .strict();

export const patchTaskSchema = taskFields
  .partial()
  .extend({
    closeSubtasks: z.boolean().optional(),
    expected: taskFields
      .pick({
        title: true,
        description: true,
        clientTicket: true,
        assigneeId: true,
        dueDate: true,
      })
      .partial()
      .strict()
      .optional(),
  })
  .strict();

const isEachOnce = (ids: string[]) => new Set(ids).size === ids.length;

const statusChangesInput = z
  .array(statusChangeSchema.refine(({ from, to }) => from !== to, "must change the status"))
  .max(MAX_NEW_SUBTASKS * 10)
  .refine((changes) => isEachOnce(changes.map(({ id }) => id)), "must name each task once");

export const undoStatusSchema = z
  .object({ changed: statusChangesInput.min(1), resumeEntryId: z.uuid().optional() })
  .strict();

export const undoCreateSchema = z
  .object({
    ids: z
      .array(z.uuid())
      .min(1)
      .max(MAX_NEW_SUBTASKS)
      .refine(isEachOnce, "must name each task once"),
    changed: statusChangesInput,
  })
  .strict();

export const undoStartSchema = z
  .object({
    startedEntryId: z.uuid(),
    stoppedEntryId: z.uuid().optional(),
    changed: statusChangesInput,
  })
  .strict();

export const projectTasksQuerySchema = z.object({
  done: z.enum(["recent", "all"]).default("recent"),
});

const searchText = z.string().trim().max(MAX_TITLE_LENGTH);

export const openTasksQuerySchema = z.union([
  z.object({ assignee: z.literal("me") }).strict(),
  z.object({ q: searchText.min(1) }).strict(),
]);

export const searchQuerySchema = z.object({ q: searchText.default("") });

export type NewSubtask = z.output<typeof newSubtaskSchema>;
export type CreateTaskInput = z.output<typeof createTaskSchema>;
export type PatchTaskInput = z.output<typeof patchTaskSchema>;
export type UndoStatusInput = z.output<typeof undoStatusSchema>;
export type UndoCreateInput = z.output<typeof undoCreateSchema>;
export type UndoStartInput = z.output<typeof undoStartSchema>;
export type DoneScope = z.output<typeof projectTasksQuerySchema>["done"];

export const taskSchema = z.object({
  id: z.string(),
  key: z.string(),
  projectId: z.string(),
  parent: z.object({ id: z.string(), key: z.string(), title: z.string() }).nullable(),
  title: z.string(),
  status: z.enum(TASK_STATUSES),
  priority: z.number(),
  labels: z.array(z.string()),
  assigneeId: z.string().nullable(),
  dueDate: z.string().nullable(),
  clientTicket: z.string().nullable(),
  createdBy: z.string(),
  createdAt: z.string(),
  finishedAt: z.string().nullable(),
  subtaskCount: z.number(),
  doneSubtaskCount: z.number(),
  trackedMinutes: z.number(),
  totalMinutes: z.number(),
});
export type Task = z.infer<typeof taskSchema>;

export const taskWithSubtasksSchema = taskSchema.extend({ subtasks: z.array(taskSchema) });
export type TaskWithSubtasks = z.infer<typeof taskWithSubtasksSchema>;

export const taskDetailSchema = taskWithSubtasksSchema.extend({
  description: z.string(),
  parentClientTicket: z.string().nullable(),
  minutesByPerson: z.array(z.object({ userId: z.string(), minutes: z.number() })),
});
export type TaskDetail = z.infer<typeof taskDetailSchema>;

export const projectTasksSchema = z.object({
  tasks: z.array(taskWithSubtasksSchema),
  hiddenDoneCount: z.number(),
});
export type ProjectTasks = z.infer<typeof projectTasksSchema>;

export const patchTaskResponseSchema = z.object({
  task: taskDetailSchema,
  changed: z.array(statusChangeSchema),
  replaced: taskSchema.pick({ assigneeId: true, dueDate: true }),
  stopped: entrySchema.nullable(),
});
export type PatchTaskResponse = z.infer<typeof patchTaskResponseSchema>;

export const createdSubtasksSchema = z.object({
  subtasks: z.array(taskSchema),
  changed: z.array(statusChangeSchema),
});

export const searchResultsSchema = z.object({
  projects: z.array(projectSchema),
  tasks: z.array(taskSchema),
});

export const openSubtasksDetailsSchema = z.object({
  openSubtasks: z.array(
    z.object({ id: z.string(), key: z.string(), title: z.string(), status: taskStatusSchema }),
  ),
});
export type OpenSubtask = z.infer<typeof openSubtasksDetailsSchema>["openSubtasks"][number];

export function entryTitleFor(title: string, parentTitle: string | null): string {
  if (parentTitle === null) {
    return title;
  }

  const separator = ": ";
  const available = MAX_TITLE_LENGTH - title.length - separator.length;

  if (parentTitle.length <= available) {
    return `${parentTitle}${separator}${title}`;
  }

  if (available < 2) {
    return title;
  }

  let kept = "";

  for (const character of parentTitle) {
    if (kept.length + character.length > available - 1) {
      break;
    }

    kept += character;
  }

  return `${kept.trimEnd()}…${separator}${title}`;
}
