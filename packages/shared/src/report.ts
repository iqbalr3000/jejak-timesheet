import type { DayOff } from "./days-off";
import { formatClockDuration, localDate, localTime, minutesBetween } from "./time";

export type ReportSourceEntry = {
  id: string;
  title: string;
  ticket: string | null;
  note: string;
  project: string | null;
  person?: { name: string; timeZone: string };
  startedAt: Date;
  endedAt: Date | null;
};

export type ReportRow = {
  id: string;
  date: string;
  start: string;
  end: string;
  ticket: string | null;
  title: string;
  note: string;
  project: string | null;
  person: string | null;
  minutes: number;
};

export type ReportDay = {
  date: string;
  minutes: number;
  rows: ReportRow[];
  dayOff: DayOff | null;
};
export type Report = {
  days: ReportDay[];
  workedDays: number;
  totalMinutes: number;
  coversSeveralProjects: boolean;
  namesPeople: boolean;
};

const CSV_HEADER = ["Date", "Start", "End", "Ticket", "Task", "Notes", "Duration", "Minutes"];
const FORMULA_PREFIX = /^[=+\-@]/;
const NEEDS_QUOTES = /[",\r\n]/;

function toRow(entry: ReportSourceEntry & { endedAt: Date }, ownTimeZone: string): ReportRow {
  const timeZone = entry.person?.timeZone ?? ownTimeZone;

  return {
    id: entry.id,
    date: localDate(entry.startedAt, timeZone),
    start: localTime(entry.startedAt, timeZone),
    end: localTime(entry.endedAt, timeZone),
    ticket: entry.ticket,
    title: entry.title,
    note: entry.note,
    project: entry.project,
    person: entry.person?.name ?? null,
    minutes: minutesBetween(entry.startedAt, entry.endedAt),
  };
}

export function buildReport(
  entries: ReportSourceEntry[],
  timeZone: string,
  daysOff: DayOff[] = [],
  namesPeople = false,
): Report {
  const rows = entries
    .filter((entry): entry is ReportSourceEntry & { endedAt: Date } => entry.endedAt !== null)
    .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime())
    .map((entry) => toRow(entry, timeZone));

  const days = new Map<string, ReportDay>(
    daysOff.map((dayOff) => [dayOff.date, { date: dayOff.date, minutes: 0, rows: [], dayOff }]),
  );

  for (const row of rows) {
    const day = days.get(row.date) ?? { date: row.date, minutes: 0, rows: [], dayOff: null };
    day.minutes += row.minutes;
    day.rows.push(row);
    days.set(row.date, day);
  }

  const sortedDays = [...days.values()].sort((a, b) => a.date.localeCompare(b.date));

  return {
    days: sortedDays,
    workedDays: sortedDays.filter((day) => day.rows.length > 0).length,
    totalMinutes: rows.reduce((sum, row) => sum + row.minutes, 0),
    coversSeveralProjects: new Set(rows.map((row) => row.project)).size > 1,
    namesPeople,
  };
}

function csvText(value: string): string {
  const guarded = FORMULA_PREFIX.test(value) ? `'${value}` : value;
  return NEEDS_QUOTES.test(guarded) ? `"${guarded.replaceAll('"', '""')}"` : guarded;
}

export function reportToCsv(report: Report): string {
  const { coversSeveralProjects, namesPeople } = report;
  const header = [
    ...CSV_HEADER,
    ...(coversSeveralProjects ? ["Project"] : []),
    ...(namesPeople ? ["Person"] : []),
  ];
  const lines = [header.join(",")];

  for (const day of report.days) {
    for (const row of day.rows) {
      lines.push(
        [
          row.date,
          row.start,
          row.end,
          csvText(row.ticket ?? ""),
          csvText(row.title),
          csvText(row.note),
          formatClockDuration(row.minutes),
          String(row.minutes),
          ...(coversSeveralProjects ? [csvText(row.project ?? "")] : []),
          ...(namesPeople ? [csvText(row.person ?? "")] : []),
        ].join(","),
      );
    }
  }

  return `${lines.join("\r\n")}\r\n`;
}
