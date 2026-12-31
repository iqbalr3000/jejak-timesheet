import { z } from "zod";

import { taskRefInput } from "./task-ref";
import { statusChangeSchema } from "./task-status";
import { daySpan, isDateString } from "./time";

export const MAX_TITLE_LENGTH = 200;
export const MAX_TICKET_LENGTH = 50;
export const MAX_NOTE_LENGTH = 5000;
export const MAX_RANGE_DAYS = 366;

export const titleInput = z
  .string()
  .trim()
  .min(1, { error: "is required" })
  .max(MAX_TITLE_LENGTH, { error: `must be at most ${MAX_TITLE_LENGTH} characters` });

export const ticketInput = z
  .string()
  .trim()
  .max(MAX_TICKET_LENGTH, { error: `must be at most ${MAX_TICKET_LENGTH} characters` })
  .refine((value) => !/\s/.test(value), { error: "must not contain spaces" })
  .nullable()
  .transform((value) => (value ? value : null));

export const noteInput = z
  .string()
  .trim()
  .max(MAX_NOTE_LENGTH, { error: `must be at most ${MAX_NOTE_LENGTH} characters` });

const projectIdInput = z.uuid().nullable();

const instantInput = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

export const dateInput = z.string().refine(isDateString, { error: "must be a YYYY-MM-DD date" });

function endsAfterStart(value: { startedAt?: Date; endedAt?: Date }): boolean {
  if (!value.startedAt || !value.endedAt) {
    return true;
  }

  return value.endedAt > value.startedAt;
}

const endsAfterStartIssue = { error: "must be after the start", path: ["endedAt"] };

const titleOrTaskIssue = { error: "is required", path: ["title"] };

export const createEntrySchema = z
  .object({
    title: titleInput.optional(),
    ticket: ticketInput.optional(),
    note: noteInput.optional(),
    projectId: projectIdInput.optional(),
    taskId: taskRefInput.nullable().optional(),
    startedAt: instantInput,
    endedAt: instantInput,
  })
  .strict()
  .refine((entry) => entry.title !== undefined || entry.taskId, titleOrTaskIssue)
  .refine(endsAfterStart, endsAfterStartIssue);

export const patchEntrySchema = z
  .object({
    title: titleInput,
    ticket: ticketInput,
    note: noteInput,
    projectId: projectIdInput,
    taskId: taskRefInput.nullable(),
    startedAt: instantInput,
    endedAt: instantInput,
  })
  .partial()
  .strict()
  .refine(endsAfterStart, endsAfterStartIssue);

const fromTaskFields = ["title", "ticket", "projectId"] as const;

export const timerStartSchema = z
  .object({
    title: titleInput.optional(),
    ticket: ticketInput.optional(),
    note: noteInput.optional(),
    projectId: projectIdInput.optional(),
    taskId: taskRefInput.optional(),
  })
  .strict()
  .refine((input) => input.title !== undefined || input.taskId, titleOrTaskIssue)
  .superRefine((input, context) => {
    for (const field of input.taskId ? fromTaskFields : []) {
      if (input[field] !== undefined) {
        context.addIssue({ code: "custom", path: [field], message: "comes from the task" });
      }
    }
  });

export const timerStopSchema = z.object({ endedAt: instantInput.optional() }).strict();

export const timerResumeSchema = z.object({ entryId: z.uuid() }).strict();

export const dateRangeSchema = z
  .object({ from: dateInput, to: dateInput })
  .refine((range) => range.from <= range.to, { error: "must not be before from", path: ["to"] })
  .refine((range) => range.from > range.to || daySpan(range.from, range.to) <= MAX_RANGE_DAYS, {
    error: `must be at most ${MAX_RANGE_DAYS} days`,
    path: ["to"],
  });

export const NO_PROJECT = "none";
export const EVERYONE = "all";

export const daysOffQuerySchema = dateRangeSchema.safeExtend({ person: z.uuid().optional() });

export const entriesQuerySchema = dateRangeSchema
  .safeExtend({
    person: z.union([z.literal(EVERYONE), z.uuid()]).optional(),
    project: z.union([z.literal(NO_PROJECT), z.uuid()]).optional(),
    client: z.uuid().optional(),
  })
  .refine((query) => !query.project || !query.client, {
    error: "can't be combined with project",
    path: ["client"],
  });

export const titlesQuerySchema = z.object({
  q: z.string().trim().max(MAX_TITLE_LENGTH).optional(),
});

export type CreateEntryInput = z.output<typeof createEntrySchema>;
export type PatchEntryInput = z.output<typeof patchEntrySchema>;
export type TimerStartInput = z.output<typeof timerStartSchema>;
export type DateRange = z.output<typeof dateRangeSchema>;
export type EntriesQuery = z.output<typeof entriesQuerySchema>;
export type EntryFilter = Pick<EntriesQuery, "project" | "client">;

export const entrySchema = z.object({
  id: z.string(),
  userId: z.string(),
  title: z.string(),
  ticket: z.string().nullable(),
  note: z.string(),
  projectId: z.string().nullable(),
  taskId: z.string().nullable(),
  taskKey: z.string().nullable(),
  startedAt: z.string(),
  endedAt: z.string().nullable(),
});

export type Entry = z.infer<typeof entrySchema>;

export const timerStartResponseSchema = z.object({
  stopped: entrySchema.nullable(),
  started: entrySchema,
  changed: z.array(statusChangeSchema),
});
export type TimerStartResponse = z.infer<typeof timerStartResponseSchema>;

export const titleSuggestionSchema = z.object({ title: z.string(), ticket: z.string().nullable() });
export type TitleSuggestion = z.infer<typeof titleSuggestionSchema>;

export const dayTotalSchema = z.object({
  date: z.string(),
  minutes: z.number(),
  clients: z.array(z.object({ clientId: z.string().nullable(), minutes: z.number() })),
});
export type DayTotal = z.infer<typeof dayTotalSchema>;

export const overlapDetailsSchema = z.object({
  conflict: z.object({
    id: z.string(),
    title: z.string(),
    startedAt: z.string(),
    endedAt: z.string().nullable(),
  }),
});
