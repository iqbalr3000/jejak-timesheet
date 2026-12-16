const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;
const FORGOTTEN_AFTER_MS = 4 * 60 * MS_PER_MINUTE;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

export type TimedEntry = { startedAt: Date; endedAt: Date | null };

function parts(instant: Date, timeZone: string): Record<string, string> {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });

  return Object.fromEntries(
    formatter.formatToParts(instant).map((part) => [part.type, part.value]),
  );
}

export function localDate(instant: Date, timeZone: string): string {
  const { year, month, day } = parts(instant, timeZone);
  return `${year}-${month}-${day}`;
}

export function localTime(instant: Date, timeZone: string): string {
  const { hour, minute } = parts(instant, timeZone);
  return `${hour}:${minute}`;
}

export function isDateString(value: string): boolean {
  const match = DATE_PATTERN.exec(value);

  if (!match) {
    return false;
  }

  const [, year, month, day] = match.map(Number);
  const utc = new Date(Date.UTC(year ?? 0, (month ?? 0) - 1, day ?? 0));
  return utc.toISOString().startsWith(value);
}

export function dateToUtc(value: string): Date {
  return new Date(`${value}T00:00:00Z`);
}

export function addDays(value: string, days: number): string {
  return new Date(dateToUtc(value).getTime() + days * MS_PER_DAY).toISOString().slice(0, 10);
}

export function daySpan(from: string, to: string): number {
  return Math.round((dateToUtc(to).getTime() - dateToUtc(from).getTime()) / MS_PER_DAY) + 1;
}

export function isoWeekday(value: string): number {
  const weekday = dateToUtc(value).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

export function minutesBetween(start: Date, end: Date): number {
  return Math.round((end.getTime() - start.getTime()) / MS_PER_MINUTE);
}

export function entryMinutes(entry: TimedEntry, now: Date): number {
  return minutesBetween(entry.startedAt, entry.endedAt ?? now);
}

export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;

  if (hours === 0) {
    return `${rest}m`;
  }

  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

export function formatClockDuration(minutes: number): string {
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}`;
}

export function isForgottenTimer(startedAt: Date, now: Date, timeZone: string): boolean {
  if (now.getTime() - startedAt.getTime() >= FORGOTTEN_AFTER_MS) {
    return true;
  }

  return localDate(startedAt, timeZone) !== localDate(now, timeZone);
}

export function minutesByDay(
  entries: TimedEntry[],
  timeZone: string,
  now: Date,
): Map<string, number> {
  const totals = new Map<string, number>();

  for (const entry of entries) {
    const day = localDate(entry.startedAt, timeZone);
    totals.set(day, (totals.get(day) ?? 0) + entryMinutes(entry, now));
  }

  return totals;
}
