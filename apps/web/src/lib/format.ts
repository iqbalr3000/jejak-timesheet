import { addDays, localDate, localTime } from "@jejak/shared/time";

import { dayLabel } from "./dates";

export function startedLabel(startedAt: Date, now: Date, timeZone: string): string {
  const day = localDate(startedAt, timeZone);
  const today = localDate(now, timeZone);
  const time = localTime(startedAt, timeZone);

  if (day === today) {
    return time;
  }

  if (day === addDays(today, -1)) {
    return `yesterday ${time}`;
  }

  return `${dayLabel(day)} ${time}`;
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  const letters = [words.at(0), words.length > 1 ? words.at(-1) : undefined];

  return letters
    .map((word) => [...(word ?? "")][0] ?? "")
    .join("")
    .toUpperCase();
}

export function formatElapsed(start: Date, now: Date): string {
  const totalSeconds = Math.max(0, Math.floor((now.getTime() - start.getTime()) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor(totalSeconds / 60) % 60;
  const seconds = totalSeconds % 60;

  return [hours, minutes, seconds].map((part) => String(part).padStart(2, "0")).join(":");
}

export function timeRange(startedAt: string, endedAt: string | null, timeZone: string): string {
  const start = localTime(new Date(startedAt), timeZone);
  const end = endedAt ? localTime(new Date(endedAt), timeZone) : "now";

  return `${start}–${end}`;
}
