import { type DayOff, dayOffLabel } from "@jejak/shared/days-off";
import type { Settings } from "@jejak/shared/settings";
import { formatDuration, isoWeekday } from "@jejak/shared/time";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { z } from "zod";

import { CheckIcon, ChevronLeftIcon, ChevronRightIcon } from "@/components/icons";
import { ProgressBar } from "@/components/progress";
import { TimesheetPage } from "@/components/sheet-page";
import {
  addMonths,
  isWorkDay,
  monthGrid,
  monthOf,
  monthRange,
  monthTitle,
  todayIn,
} from "@/lib/dates";
import { useDays, useDaysOff, useSettings } from "@/lib/queries";

const searchSchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/)
    .optional()
    .catch(undefined),
});

export const Route = createFileRoute("/_app/calendar")({
  validateSearch: searchSchema,
  component: CalendarPage,
});

const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function CalendarPage() {
  const settings = useSettings().data;

  if (!settings) {
    return (
      <TimesheetPage>
        <p className="text-muted">Loading…</p>
      </TimesheetPage>
    );
  }

  return <CalendarView settings={settings} />;
}

function CalendarView({ settings }: { settings: Settings }) {
  const today = todayIn(settings.timezone);
  const month = Route.useSearch().month ?? monthOf(today);
  const navigate = useNavigate({ from: "/calendar" });
  const days = useDays(monthRange(month));
  const daysOff = useDaysOff(monthRange(month));
  const totals = new Map((days.data ?? []).map((day) => [day.date, day.minutes]));
  const dayOffByDate = new Map((daysOff.data ?? []).map((dayOff) => [dayOff.date, dayOff]));
  const hasTarget = (day: string) => isWorkDay(day, settings.workDays) && !dayOffByDate.has(day);
  const target = settings.dailyTargetMinutes;
  const monthDays = monthGrid(month).filter((day): day is string => day !== null);
  const pastDays = monthDays.filter((day) => day <= today);
  const trackedTotal = pastDays.reduce((sum, day) => sum + (totals.get(day) ?? 0), 0);
  const daysWorked = pastDays.filter((day) => (totals.get(day) ?? 0) > 0).length;
  const daysAtTarget = pastDays.filter(
    (day) => hasTarget(day) && (totals.get(day) ?? 0) >= target,
  ).length;
  const goToMonth = (offset: number) => navigate({ search: { month: addMonths(month, offset) } });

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
        <Link to="/report" search={{ preset: "custom", ...monthRange(month) }} className="btn">
          Report for this month
        </Link>
      </div>

      <div className="mb-4 grid grid-cols-3 gap-2.5">
        {[
          [formatDuration(trackedTotal), "tracked"],
          [String(daysWorked), "days worked"],
          [daysOff.data ? String(daysAtTarget) : "–", "days at target"],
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
          Couldn't load totals: {days.error.message}
        </p>
      )}
      {daysOff.isError && (
        <p role="alert" className="mb-3 text-danger">
          Couldn't load days off: {daysOff.error.message}
        </p>
      )}

      <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
        {weekdays.map((weekday) => (
          <div key={weekday} className="px-1.5 py-1 text-[13px] font-semibold text-muted">
            {weekday}
          </div>
        ))}
        {monthDays.map((day, index) => (
          <DayCell
            key={day}
            day={day}
            startColumn={index === 0 ? isoWeekday(day) : undefined}
            minutes={totals.get(day) ?? 0}
            target={target}
            isToday={day === today}
            isFuture={day > today}
            isWorkDay={hasTarget(day)}
            dayOff={dayOffByDate.get(day)}
            areDaysOffLoaded={daysOff.data !== undefined}
          />
        ))}
      </div>
    </TimesheetPage>
  );
}

function DayCell({
  day,
  startColumn,
  minutes,
  target,
  isToday,
  isFuture,
  isWorkDay,
  dayOff,
  areDaysOffLoaded,
}: {
  day: string;
  startColumn?: number;
  minutes: number;
  target: number;
  isToday: boolean;
  isFuture: boolean;
  isWorkDay: boolean;
  dayOff?: DayOff;
  areDaysOffLoaded: boolean;
}) {
  const dayNumber = Number(day.slice(8));
  const tracked = minutes > 0 ? formatDuration(minutes) : "nothing";
  const spokenDayOff = dayOff ? `, ${dayOffLabel(dayOff)}` : "";
  const showProgress = areDaysOffLoaded && isWorkDay && !isFuture;

  return (
    <Link
      to="/day"
      search={{ date: day }}
      aria-label={`${dayNumber} ${monthTitle(day.slice(0, 7))}: ${tracked} tracked${spokenDayOff}`}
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
      <span className="hidden text-[13px] font-medium text-warn sm:block">
        +{formatDuration(minutes - target)} over
      </span>
    );
  }

  if (minutes === target) {
    return (
      <span className="hidden items-center gap-1 text-[13px] text-done sm:flex">
        <CheckIcon />
        Met
      </span>
    );
  }

  return (
    <span className="hidden text-[13px] text-muted sm:block">
      {isToday ? "In progress" : `${formatDuration(target - minutes)} short`}
    </span>
  );
}
