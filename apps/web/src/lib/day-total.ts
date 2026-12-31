import type { Entry } from "@jejak/shared/entries";
import { entryMinutes } from "@jejak/shared/time";

export function trackedMinutes(entry: Entry, now: Date): number {
  return entryMinutes(
    {
      startedAt: new Date(entry.startedAt),
      endedAt: entry.endedAt ? new Date(entry.endedAt) : null,
    },
    now,
  );
}

export function totalMinutes(entries: Entry[], now: Date): number {
  return entries.reduce((sum, entry) => sum + trackedMinutes(entry, now), 0);
}
