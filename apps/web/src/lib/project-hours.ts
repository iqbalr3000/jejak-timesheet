import type { Entry } from "@jejak/shared/entries";
import { localDate } from "@jejak/shared/time";

import { totalMinutes, trackedMinutes } from "./day-total";

export type WorkSession = { entry: Entry; date: string; minutes: number };

export type WorkItem = {
  id: string;
  title: string;
  taskKey: string | null;
  minutes: number;
  lastDate: string;
  sessions: WorkSession[];
};

export type PersonHours = {
  userId: string;
  minutes: number;
  days: number;
  items: WorkItem[];
};

export function personHours(
  userId: string,
  entries: Entry[],
  timeZone: string,
  now: Date,
): PersonHours {
  const own = entries.filter((entry) => entry.userId === userId);
  const groups = new Map<string, WorkSession[]>();

  for (const entry of own) {
    const id = entry.taskId ?? `title:${entry.title}`;
    const session = {
      entry,
      date: localDate(new Date(entry.startedAt), timeZone),
      minutes: trackedMinutes(entry, now),
    };
    groups.set(id, [...(groups.get(id) ?? []), session]);
  }

  const items = [...groups].flatMap(([id, sessions]) => {
    const newestFirst = sessions.toSorted((a, b) =>
      b.entry.startedAt.localeCompare(a.entry.startedAt),
    );
    const [latest] = newestFirst;

    return latest
      ? [
          {
            id,
            title: latest.entry.title,
            taskKey: latest.entry.taskKey,
            minutes: sessions.reduce((sum, { minutes }) => sum + minutes, 0),
            lastDate: latest.date,
            sessions: newestFirst,
          },
        ]
      : [];
  });

  return {
    userId,
    minutes: totalMinutes(own, now),
    days: new Set([...groups.values()].flat().map(({ date }) => date)).size,
    items: items.toSorted((a, b) => b.minutes - a.minutes || a.title.localeCompare(b.title)),
  };
}
