import { formatClockDuration, localDate, localTime, minutesBetween } from "./time";

export type ReportSourceEntry = {
  id: string;
  title: string;
  ticket: string | null;
  note: string;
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
  minutes: number;
};

export type ReportDay = { date: string; minutes: number; rows: ReportRow[] };
export type TicketTotal = { ticket: string | null; minutes: number };
export type Report = { days: ReportDay[]; tickets: TicketTotal[]; totalMinutes: number };

const CSV_HEADER = ["Date", "Start", "End", "Ticket", "Task", "Notes", "Duration", "Minutes"];
const FORMULA_PREFIX = /^[=+\-@]/;
const NEEDS_QUOTES = /[",\r\n]/;

function toRow(entry: ReportSourceEntry & { endedAt: Date }, timeZone: string): ReportRow {
  return {
    id: entry.id,
    date: localDate(entry.startedAt, timeZone),
    start: localTime(entry.startedAt, timeZone),
    end: localTime(entry.endedAt, timeZone),
    ticket: entry.ticket,
    title: entry.title,
    note: entry.note,
    minutes: minutesBetween(entry.startedAt, entry.endedAt),
  };
}

function compareTickets(a: TicketTotal, b: TicketTotal): number {
  if (a.ticket === null) {
    return 1;
  }

  if (b.ticket === null) {
    return -1;
  }

  return b.minutes - a.minutes || a.ticket.localeCompare(b.ticket);
}

export function buildReport(entries: ReportSourceEntry[], timeZone: string): Report {
  const rows = entries
    .filter((entry): entry is ReportSourceEntry & { endedAt: Date } => entry.endedAt !== null)
    .sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime())
    .map((entry) => toRow(entry, timeZone));

  const days = new Map<string, ReportDay>();
  const tickets = new Map<string | null, number>();

  for (const row of rows) {
    const day = days.get(row.date) ?? { date: row.date, minutes: 0, rows: [] };
    day.minutes += row.minutes;
    day.rows.push(row);
    days.set(row.date, day);
    tickets.set(row.ticket, (tickets.get(row.ticket) ?? 0) + row.minutes);
  }

  return {
    days: [...days.values()],
    tickets: [...tickets].map(([ticket, minutes]) => ({ ticket, minutes })).sort(compareTickets),
    totalMinutes: rows.reduce((sum, row) => sum + row.minutes, 0),
  };
}

function csvText(value: string): string {
  const guarded = FORMULA_PREFIX.test(value) ? `'${value}` : value;
  return NEEDS_QUOTES.test(guarded) ? `"${guarded.replaceAll('"', '""')}"` : guarded;
}

export function reportToCsv(report: Report): string {
  const lines = [CSV_HEADER.join(",")];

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
        ].join(","),
      );
    }
  }

  return `${lines.join("\r\n")}\r\n`;
}
