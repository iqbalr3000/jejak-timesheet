import { MAX_NOTE_LENGTH, noteInput, ticketInput, titleInput } from "@jejak/shared/entries";
import type { z } from "zod";

const messages = {
  title: "Give the task a short name.",
  ticket: "No spaces, up to 50 characters, or leave it empty.",
  note: `Use at most ${MAX_NOTE_LENGTH.toLocaleString("en")} characters.`,
};

export function validateNote(note: string): string | undefined {
  return noteInput.safeParse(note).success ? undefined : messages.note;
}

export function schemaErrors(schema: z.ZodType, value: unknown): Record<string, string> {
  const result = schema.safeParse(value);
  const errors: Record<string, string> = {};

  for (const issue of result.error?.issues ?? []) {
    errors[String(issue.path[0])] ??= issue.message;
  }

  return errors;
}

export function validateTitleAndTicket(title: string, ticket: string): Record<string, string> {
  const errors: Record<string, string> = {};

  if (!titleInput.safeParse(title).success) {
    errors.title = messages.title;
  }

  if (!ticketInput.safeParse(ticket).success) {
    errors.ticket = messages.ticket;
  }

  return errors;
}
