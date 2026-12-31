import { addDays, dateToUtc, isoWeekday, localDate } from "@jejak/shared/time";

export type DateRange = { from: string; to: string };

const MS_PER_MINUTE = 60_000;

function offsetMinutes(instant: number, timeZone: string): number {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = Object.fromEntries(
    formatter.formatToParts(new Date(instant)).map((part) => [part.type, Number(part.value)]),
  );
  const asUtc = Date.UTC(
    parts.year ?? 0,
    (parts.month ?? 1) - 1,
    parts.day ?? 1,
    parts.hour ?? 0,
    parts.minute ?? 0,
    parts.second ?? 0,
  );

  return Math.round((asUtc - Math.floor(instant / 1000) * 1000) / MS_PER_MINUTE);
}

export function zonedToInstant(date: string, time: string, timeZone: string): Date {
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  const wallClockAsUtc = dateToUtc(date).getTime() + (hour * 60 + minute) * MS_PER_MINUTE;
  const firstGuess = wallClockAsUtc - offsetMinutes(wallClockAsUtc, timeZone) * MS_PER_MINUTE;
  const corrected = wallClockAsUtc - offsetMinutes(firstGuess, timeZone) * MS_PER_MINUTE;

  return new Date(corrected);
}

export function todayIn(timeZone: string, now: Date = new Date()): string {
  return localDate(now, timeZone);
}

export function longDate(date: string): string {
  const formatted = new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).formatToParts(dateToUtc(date));
  const part = (type: string) => formatted.find((item) => item.type === type)?.value ?? "";

  return `${part("weekday")}, ${part("day")} ${part("month")}`;
}

export function shortDate(date: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(dateToUtc(date));
}

export function dayLabel(date: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(dateToUtc(date));
}

export function dayMonth(date: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
  }).format(dateToUtc(date));
}

export function monthTitle(month: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    month: "long",
    year: "numeric",
  }).format(dateToUtc(`${month}-01`));
}

export function monthOf(date: string): string {
  return date.slice(0, 7);
}

export function addMonths(month: string, months: number): string {
  const [year = 0, monthIndex = 1] = month.split("-").map(Number);
  const shifted = new Date(Date.UTC(year, monthIndex - 1 + months, 1));

  return shifted.toISOString().slice(0, 7);
}

export function monthRange(month: string): DateRange {
  const from = `${month}-01`;
  const to = addDays(`${addMonths(month, 1)}-01`, -1);

  return { from, to };
}

export function monthGrid(month: string): (string | null)[] {
  const { from, to } = monthRange(month);
  const leadingBlanks = isoWeekday(from) - 1;
  const days: (string | null)[] = Array.from({ length: leadingBlanks }, () => null);

  for (let day = from; day <= to; day = addDays(day, 1)) {
    days.push(day);
  }

  return days;
}

export type RangePreset = "today" | "week" | "month" | "last" | "custom";

export function presetRange(preset: Exclude<RangePreset, "custom">, today: string): DateRange {
  if (preset === "today") {
    return { from: today, to: today };
  }

  if (preset === "week") {
    return { from: addDays(today, 1 - isoWeekday(today)), to: today };
  }

  if (preset === "month") {
    return { from: `${monthOf(today)}-01`, to: today };
  }

  return monthRange(addMonths(monthOf(today), -1));
}

export function isWorkDay(date: string, workDays: number[]): boolean {
  return workDays.includes(isoWeekday(date));
}
