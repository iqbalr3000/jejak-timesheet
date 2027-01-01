import { type DayOff, dayOffLabel } from "@jejak/shared/days-off";
import type { DayTotal } from "@jejak/shared/entries";
import { type ClientLimit, isOver } from "@jejak/shared/limits";
import type { Project } from "@jejak/shared/projects";
import type { Settings } from "@jejak/shared/settings";
import { formatDuration, isoWeekday } from "@jejak/shared/time";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { z } from "zod";

import { CheckIcon, ChevronLeftIcon, ChevronRightIcon } from "@/components/icons";
import { ProgressBar } from "@/components/progress";
import { TimesheetPage } from "@/components/sheet-page";
import { errorMessage } from "@/lib/api";
import {
  addMonths,
  isWorkDay,
  monthGrid,
  monthOf,
  monthRange,
  monthTitle,
  todayIn,
} from "@/lib/dates";
import { useLimits } from "@/lib/limit-queries";
import { useProjects } from "@/lib/project-queries";
import { clientsOf } from "@/lib/projects";
import { useDays, useDaysOff, useSettings } from "@/lib/queries";
import { clientName, knownClientUsage, leftText, timeOfLimit } from "@/lib/usage";

const searchSchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional()
    .catch(undefined),
  client: z.string().optional().catch(undefined),
});

export const Route = createFileRoute("/_app/calendar")({
  validateSearch: searchSchema,
  component: CalendarPage,
});

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function CalendarPage() {
  const settings = useSettings().data;
  const projects = useProjects().data;
  const limits = useLimits();

  if (limits.isError && !limits.data) {
    return (
      <TimesheetPage>
        <p role="alert" className="text-danger">
          Couldn't load the limits: {errorMessage(limits.error)}
        </p>
      </TimesheetPage>
    );
  }

  if (!settings || !projects || !limits.data) {
    return (
      <TimesheetPage>
        <p className="text-muted">Loading…</p>
      </TimesheetPage>
    );
  }

  const own = limits.data.filter(({ userId }) => userId === settings.id);

  return <CalendarView settings={settings} projects={projects} limits={own} />;
}

type DaySummary = {
  minutes: number;
  target: number | null;
  clientNames: string[];
  overCount: number;
  details: string;
};

type SummaryInput = {
  total: DayTotal | undefined;
  date: string;
  clientId: string | undefined;
  isLimitedDay: boolean;
  settings: Settings;
  projects: Project[];
  limits: ClientLimit[];
};

function summarize(input: SummaryInput): DaySummary {
  const { total, date, clientId, isLimitedDay, settings, projects, limits } = input;
  const minutes = total?.minutes ?? 0;

  if (clientsOf(projects).length === 0) {
    const target = isLimitedDay ? settings.dailyTargetMinutes : null;
    return { minutes, target, clientNames: [], overCount: 0, details: "" };
  }

  const usage = knownClientUsage({
    projects,
    limits,
    tracked: total?.clients ?? [],
    date,
    isLimitedDay,
  });

  if (clientId) {
    const ofClient = usage.find((item) => item.clientId === clientId);
    const target = ofClient?.limit ?? null;
    return { minutes: ofClient?.minutes ?? 0, target, clientNames: [], overCount: 0, details: "" };
  }

  const worked = usage.filter((item) => item.minutes > 0);
  const workedClients = worked.filter((item) => item.clientId !== null);

  return {
    minutes,
    target: null,
    clientNames: (workedClients.length > 0 ? workedClients : worked).map((item) =>
      clientName(projects, item.clientId),
    ),
    overCount: worked.filter(isOver).length,
    details: worked
      .map((item) => `${clientName(projects, item.clientId)}: ${timeOfLimit(item)}`)
      .join("\n"),
  };
}

type ViewProps = { settings: Settings; projects: Project[]; limits: ClientLimit[] };

function CalendarView({ settings, projects, limits }: ViewProps) {
  const today = todayIn(settings.timezone);
  const search = Route.useSearch();
  const month = search.month ?? monthOf(today);
  const navigate = useNavigate({ from: "/calendar" });
  const days = useDays(monthRange(month));
  const daysOff = useDaysOff(monthRange(month));
  const clients = clientsOf(projects);
  const clientId = clients.find(({ id }) => id === search.client)?.id;
  const totals = new Map((days.data ?? []).map((day) => [day.date, day]));
  const dayOffByDate = new Map((daysOff.data ?? []).map((dayOff) => [dayOff.date, dayOff]));
  const isLimitedDay = (day: string) =>
    isWorkDay(day, settings.workDays) && !dayOffByDate.has(day) && daysOff.data !== undefined;
  const monthDays = monthGrid(month).filter((day): day is string => day !== null);
  const summaries = new Map(
    monthDays.map((date) => [
      date,
      summarize({
        total: totals.get(date),
        date,
        clientId,
        isLimitedDay: isLimitedDay(date),
        settings,
        projects,
        limits,
      }),
    ]),
  );
  const past = monthDays.filter((day) => day <= today).flatMap((day) => summaries.get(day) ?? []);
  const goToMonth = (offset: number) =>
    navigate({ search: (current) => ({ ...current, month: addMonths(month, offset) }) });
  const pickClient = (client: string) =>
    navigate({ search: (current) => ({ ...current, client: client || undefined }) });

  return (
    <TimesheetPage>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="-ml-2 flex items-center gap-1">
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            aria-label="Previous month"
            onClick={() => goToMonth(-1)}
          >
            <ChevronLeftIcon />
          </button>
          <h2 className="text-2xl sm:min-w-60 sm:text-center sm:text-3xl">{monthTitle(month)}</h2>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            aria-label="Next month"
            onClick={() => goToMonth(1)}
          >
            <ChevronRightIcon />
          </button>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {clients.length > 0 && (
            <select
              aria-label="Client"
              className="field w-auto! max-w-60"
              value={clientId ?? ""}
              onChange={(event) => pickClient(event.target.value)}
            >
              <option value="">All clients</option>
              {clients.map((client) => (
                <option key={client.id} value={client.id}>
                  {client.name}
                </option>
              ))}
            </select>
          )}
          <Link
            to="/report"
            search={{ preset: "custom", ...monthRange(month), client: clientId }}
            className="btn"
          >
            Report for this month
          </Link>
        </div>
      </div>

      <div className="mb-4 grid grid-cols-3 gap-2.5">
        {[
          [formatDuration(past.reduce((sum, day) => sum + day.minutes, 0)), "tracked"],
          [String(past.filter((day) => day.minutes > 0).length), "days worked"],
          thirdNumber({
            past,
            isLoaded: daysOff.data !== undefined,
            hasClients: clients.length > 0,
            clientId,
          }),
        ].map(([value, label]) => (
          <div key={label} className="rounded-card bg-surface p-2.5 text-muted sm:px-3.5 sm:py-3">
            <b className="block text-lg font-semibold tracking-tight text-ink tabular-nums sm:text-2xl">
              {value}
            </b>
            {label}
          </div>
        ))}
      </div>

      {days.isError && (
        <p role="alert" className="mb-3 text-danger">
          Couldn't load totals: {errorMessage(days.error)}
        </p>
      )}
      {daysOff.isError && (
        <p role="alert" className="mb-3 text-danger">
          Couldn't load days off: {errorMessage(daysOff.error)}
        </p>
      )}

      <div className="grid grid-cols-7 gap-0.5 sm:gap-2">
        {weekdays.map((weekday) => (
          <div key={weekday} className="px-1.5 py-1 text-[13px] font-semibold text-muted">
            {weekday}
          </div>
        ))}
        {monthDays.map((day, index) => {
          const summary = summaries.get(day);

          return summary ? (
            <DayCell
              key={day}
              day={day}
              summary={summary}
              startColumn={index === 0 ? isoWeekday(day) : undefined}
              isToday={day === today}
              isFuture={day > today}
              isWorkDay={isWorkDay(day, settings.workDays) && !dayOffByDate.has(day)}
              dayOff={dayOffByDate.get(day)}
            />
          ) : null;
        })}
      </div>
    </TimesheetPage>
  );
}

type ThirdNumberInput = {
  past: DaySummary[];
  isLoaded: boolean;
  hasClients: boolean;
  clientId: string | undefined;
};

function thirdNumber({ past, isLoaded, hasClients, clientId }: ThirdNumberInput): string[] {
  const reached = past.filter(({ minutes, target }) => target !== null && minutes >= target).length;
  const hasTarget = past.some(({ target }) => target !== null);

  if (!hasClients) {
    return [isLoaded ? String(reached) : "–", "days at target"];
  }

  if (!clientId) {
    const over = past.filter(({ overCount }) => overCount > 0).length;
    return [isLoaded ? String(over) : "–", "days over a limit"];
  }

  return hasTarget ? [String(reached), "days limit reached"] : ["–", "no daily limit"];
}

type DayCellProps = {
  day: string;
  summary: DaySummary;
  startColumn?: number;
  isToday: boolean;
  isFuture: boolean;
  isWorkDay: boolean;
  dayOff?: DayOff;
};

function DayCell(props: DayCellProps) {
  const { day, summary, startColumn, isToday, isFuture, isWorkDay, dayOff } = props;
  const { minutes, target, clientNames, overCount } = summary;
  const dayNumber = Number(day.slice(8));
  const tracked = minutes > 0 ? formatDuration(minutes) : "nothing";
  const status =
    target === null ? "" : `, ${leftText({ minutes, limit: target, hasLimitSet: true })}`;
  const over = overCount > 0 ? `, ${overCount} over the limit` : "";
  const spokenDayOff = dayOff ? `, ${dayOffLabel(dayOff)}` : "";
  const showProgress = target !== null && !isFuture;

  return (
    <Link
      to="/day"
      search={{ date: day }}
      title={summary.details || undefined}
      aria-label={`${dayNumber} ${monthTitle(day.slice(0, 7))}: ${tracked} tracked${isFuture ? "" : status}${over}${spokenDayOff}`}
      style={startColumn ? { gridColumnStart: startColumn } : undefined}
      className={`flex min-h-18 flex-col gap-1 rounded-lg border p-1.5 text-left hover:border-field-line sm:min-h-26 sm:px-2 ${isWorkDay ? "bg-bg" : "bg-surface"} ${isToday ? "border-accent ring-1 ring-accent" : "border-line"}`}
    >
      <span className="font-semibold">{dayNumber}</span>
      {minutes > 0 && (
        <span className="text-[13px] font-semibold tabular-nums sm:text-[15px]">
          {formatDuration(minutes)}
        </span>
      )}
      {!isWorkDay && (
        <span className="hidden text-[13px] break-words text-muted sm:line-clamp-2">
          {dayOff?.reason || "Day off"}
        </span>
      )}
      {clientNames.length > 0 && (
        <span className="hidden truncate text-[13px] text-muted sm:block">
          {clientNames.length === 1 ? clientNames[0] : `${clientNames.length} clients`}
        </span>
      )}
      {overCount > 0 && (
        <span className="text-xs font-medium text-warn sm:text-[13px]">
          <span className="sm:hidden">Over</span>
          <span className="max-sm:hidden">
            {clientNames.length === 1 ? "Over the limit" : `${overCount} over limit`}
          </span>
        </span>
      )}
      {showProgress && <CellStatus minutes={minutes} target={target} isToday={isToday} />}
      {showProgress && (
        <div className="mt-auto" aria-hidden="true">
          <ProgressBar tracked={minutes} target={target} label="Progress" />
        </div>
      )}
    </Link>
  );
}

function CellStatus({
  minutes,
  target,
  isToday,
}: {
  minutes: number;
  target: number;
  isToday: boolean;
}) {
  if (minutes > target) {
    return (
      <span className="text-xs font-medium text-warn sm:text-[13px]">
        <span className="sm:hidden">Over</span>
        <span className="max-sm:hidden">+{formatDuration(minutes - target)} over</span>
      </span>
    );
  }

  if (minutes === target) {
    return (
      <span className="flex items-center gap-1 text-xs text-done sm:text-[13px]">
        <span className="max-sm:hidden">
          <CheckIcon />
        </span>
        <span className="sm:hidden">Met</span>
        <span className="max-sm:hidden">Reached</span>
      </span>
    );
  }

  return (
    <span className="hidden text-[13px] text-muted sm:block">
      {isToday ? "In progress" : `${formatDuration(target - minutes)} short`}
    </span>
  );
}
