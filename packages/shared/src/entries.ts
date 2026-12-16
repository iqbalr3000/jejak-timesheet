import { z } from "zod";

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

const instantInput = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

export const dateInput = z.string().refine(isDateString, { error: "must be a YYYY-MM-DD date" });

function endsAfterStart(value: { startedAt?: Date; endedAt?: Date }): boolean {
  if (!value.startedAt || !value.endedAt) {
    return true;
  }

  return value.endedAt > value.startedAt;
}

const endsAfterStartIssue = { error: "must be after the start", path: ["endedAt"] };

export const createEntrySchema = z
  .object({
    title: titleInput,
    ticket: ticketInput.optional(),
    note: noteInput.optional(),
    startedAt: instantInput,
    endedAt: instantInput,
  })
  .strict()
  .refine(endsAfterStart, endsAfterStartIssue);

export const patchEntrySchema = z
  .object({
    title: titleInput,
    ticket: ticketInput,
    note: noteInput,
    startedAt: instantInput,
    endedAt: instantInput,
  })
  .partial()
  .strict()
  .refine(endsAfterStart, endsAfterStartIssue);

export const timerStartSchema = z
  .object({
    title: titleInput,
    ticket: ticketInput.optional(),
    note: noteInput.optional(),
  })
  .strict();

export const timerStopSchema = z.object({ endedAt: instantInput.optional() }).strict();

export const dateRangeSchema = z
  .object({ from: dateInput, to: dateInput })
  .refine((range) => range.from <= range.to, { error: "must not be before from", path: ["to"] })
  .refine((range) => range.from > range.to || daySpan(range.from, range.to) <= MAX_RANGE_DAYS, {
    error: `must be at most ${MAX_RANGE_DAYS} days`,
    path: ["to"],
  });

export const titlesQuerySchema = z.object({
  q: z.string().trim().max(MAX_TITLE_LENGTH).optional(),
});

export type CreateEntryInput = z.output<typeof createEntrySchema>;
export type PatchEntryInput = z.output<typeof patchEntrySchema>;
export type TimerStartInput = z.output<typeof timerStartSchema>;
export type DateRange = z.output<typeof dateRangeSchema>;

export const entrySchema = z.object({
  id: z.string(),
  title: z.string(),
  ticket: z.string().nullable(),
  note: z.string(),
  startedAt: z.string(),
  endedAt: z.string().nullable(),
});

export type Entry = z.infer<typeof entrySchema>;

export const timerStartResponseSchema = z.object({
  stopped: entrySchema.nullable(),
  started: entrySchema,
});

export const titleSuggestionSchema = z.object({ title: z.string(), ticket: z.string().nullable() });
export type TitleSuggestion = z.infer<typeof titleSuggestionSchema>;

export const dayTotalSchema = z.object({ date: z.string(), minutes: z.number() });
export type DayTotal = z.infer<typeof dayTotalSchema>;

export const overlapDetailsSchema = z.object({
  conflict: z.object({
    id: z.string(),
    title: z.string(),
    startedAt: z.string(),
    endedAt: z.string().nullable(),
  }),
});
