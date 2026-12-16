import { addDays } from "@jejak/shared/time";

import { zonedToInstant } from "./dates";
import type { EntryDraft } from "./queries";

export type EntryFormState = {
  title: string;
  ticket: string;
  note: string;
  date: string;
  start: string;
  end: string;
};

export function endDateOf(form: EntryFormState): string {
  return form.end < form.start ? addDays(form.date, 1) : form.date;
}

export function formInstants(form: EntryFormState, timeZone: string) {
  return {
    startedAt: zonedToInstant(form.date, form.start, timeZone),
    endedAt: zonedToInstant(endDateOf(form), form.end, timeZone),
  };
}

export function editChanges(
  initial: EntryFormState,
  current: EntryFormState,
  timeZone: string,
): Partial<EntryDraft> {
  const changes: Partial<EntryDraft> = {
    title: current.title,
    ticket: current.ticket,
    note: current.note,
  };
  const { startedAt, endedAt } = formInstants(current, timeZone);
  const startChanged = current.date !== initial.date || current.start !== initial.start;
  const endChanged = current.end !== initial.end || endDateOf(current) !== endDateOf(initial);

  if (startChanged) {
    changes.startedAt = startedAt.toISOString();
  }

  if (endChanged) {
    changes.endedAt = endedAt.toISOString();
  }

  return changes;
}
