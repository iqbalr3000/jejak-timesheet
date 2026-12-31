import type { Entry } from "@jejak/shared/entries";
import { addDays, localDate } from "@jejak/shared/time";

import { type DateRange, presetRange, todayIn } from "./dates";

export function weekOfEveryone(today: string): DateRange {
  const { from } = presetRange("week", addDays(today, -1));

  return { from, to: addDays(today, 1) };
}

export function entriesThisWeek(
  entries: Entry[],
  person: { id: string; timeZone: string },
  now: Date,
): Entry[] {
  const { from, to } = presetRange("week", todayIn(person.timeZone, now));

  return entries.filter((entry) => {
    const date = localDate(new Date(entry.startedAt), person.timeZone);
    return entry.userId === person.id && date >= from && date <= to;
  });
}
