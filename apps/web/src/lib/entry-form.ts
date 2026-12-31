import type { Entry } from "@jejak/shared/entries";
import { addDays, localDate, localTime } from "@jejak/shared/time";

import { zonedToInstant } from "./dates";
import type { EntryDraft } from "./queries";

export type LinkedTask = { id: string; key: string; projectId: string };

export type EntryFormState = {
  title: string;
  ticket: string;
  note: string;
  projectId: string | null;
  task?: LinkedTask | null;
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

const DAY_START = "09:00";
const MIDNIGHT = "00:00";
const MS_PER_HOUR = 3_600_000;

function lastHour(end: Date, earliest: Date): Date {
  return new Date(Math.max(end.getTime() - MS_PER_HOUR, earliest.getTime()));
}

export function nextFreeTimes(
  entries: Entry[],
  date: string,
  timeZone: string,
  now: Date,
): Pick<EntryFormState, "start" | "end"> {
  const running = entries.find((entry) => entry.endedAt === null);
  const ends = entries.flatMap((entry) => entry.endedAt ?? []).sort();
  const lastEnd = ends.at(-1);
  const isToday = localDate(now, timeZone) === date;
  const freeUntil = new Date(running?.startedAt ?? now);
  const firstStart = isToday
    ? lastHour(freeUntil, zonedToInstant(date, MIDNIGHT, timeZone))
    : zonedToInstant(date, DAY_START, timeZone);
  const startedAt = lastEnd ? new Date(lastEnd) : firstStart;
  const endedAt = isToday ? freeUntil : new Date(startedAt.getTime() + MS_PER_HOUR);

  if (localDate(startedAt, timeZone) !== date) {
    return { start: "", end: "" };
  }

  const start = localTime(startedAt, timeZone);
  const end = localTime(endedAt, timeZone);

  return { start, end: endedAt > startedAt && end !== start ? end : "" };
}

export function valuesBefore(entry: Entry, changes: Partial<EntryDraft>): Partial<EntryDraft> {
  const { title, ticket, note, projectId, taskId, startedAt, endedAt } = entry;

  return {
    title,
    ticket: ticket ?? "",
    note,
    ...("projectId" in changes && { projectId }),
    ...("taskId" in changes && { taskId, projectId }),
    ...(changes.startedAt !== undefined && { startedAt }),
    ...(changes.endedAt !== undefined && { endedAt: endedAt ?? startedAt }),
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

  const taskId = current.task?.id ?? null;

  if (taskId !== (initial.task?.id ?? null)) {
    changes.taskId = taskId;
  }

  if (!current.task && current.projectId !== initial.projectId) {
    changes.projectId = current.projectId;
  }

  if (startChanged) {
    changes.startedAt = startedAt.toISOString();
  }

  if (endChanged) {
    changes.endedAt = endedAt.toISOString();
  }

  return changes;
}
