import type { Settings } from "@jejak/shared/settings";
import { addDays, formatDuration, isDateString } from "@jejak/shared/time";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";

import { DayClients, useHasClients } from "@/components/client-usage";
import { DayOffControl } from "@/components/day-off-control";
import { type DialogMode, EntryDialog } from "@/components/entry-dialog";
import { EntryList } from "@/components/entry-list";
import { ForgottenTimer } from "@/components/forgotten-banner";
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "@/components/icons";
import { DayProgress } from "@/components/progress";
import { TimesheetPage } from "@/components/sheet-page";
import { TimerCard } from "@/components/timer-card";
import { errorMessage } from "@/lib/api";
import { isWorkDay, longDate, todayIn } from "@/lib/dates";
import { totalMinutes } from "@/lib/day-total";
import { useNow } from "@/lib/hooks";
import { useDaysOff, useEntries, useRunningTimer, useSettings } from "@/lib/queries";

const searchSchema = z.object({
  date: z.string().refine(isDateString).optional().catch(undefined),
});

export const Route = createFileRoute("/_app/day")({
  validateSearch: searchSchema,
  component: DayPage,
});

function DayPage() {
  const settings = useSettings().data;

  if (!settings) {
    return (
      <TimesheetPage>
        <p className="text-muted">Loading…</p>
      </TimesheetPage>
    );
  }

  return <DayView settings={settings} />;
}

function DayView({ settings }: { settings: Settings }) {
  const timer = useRunningTimer();
  const running = timer.data ?? null;
  const now = useNow(running ? 1000 : 30_000);
  const today = todayIn(settings.timezone, now);
  const date = Route.useSearch().date ?? today;
  const isToday = date === today;
  const entries = useEntries({ from: date, to: date });
  const daysOff = useDaysOff({ from: date, to: date });
  const dayOff = daysOff.data?.[0];
  const isWeeklyWorkDay = isWorkDay(date, settings.workDays);
  const navigate = useNavigate({ from: "/day" });
  const [dialog, setDialog] = useState<DialogMode | null>(null);
  const hasClients = useHasClients();
  const list = entries.data ?? [];
  const tracked = totalMinutes(list, now);
  const goTo = (target: string) =>
    navigate({ search: { date: target === today ? undefined : target } });

  return (
    <TimesheetPage>
      <ForgottenTimer settings={settings} />

      <div className="mb-6 flex flex-wrap items-end justify-between gap-x-10 gap-y-4">
        <div>
          <div className="mb-1 -ml-2 flex flex-wrap items-center gap-0.5">
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              aria-label="Previous day"
              onClick={() => goTo(addDays(date, -1))}
            >
              <ChevronLeftIcon />
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-icon"
              aria-label="Next day"
              onClick={() => goTo(addDays(date, 1))}
            >
              <ChevronRightIcon />
            </button>
            {!isToday && (
              <button type="button" className="btn btn-ghost" onClick={() => goTo(today)}>
                Back to today
              </button>
            )}
          </div>
          <h2 className="text-2xl leading-tight sm:text-3xl">
            {isToday ? "Today" : longDate(date)}
          </h2>
          <p className="text-muted">
            {isToday ? `${longDate(date)} ${date.slice(0, 4)}` : date.slice(0, 4)}
            {hasClients && dayOff && `, day off${dayOff.reason ? `: ${dayOff.reason}` : ""}`}
          </p>
        </div>
        {hasClients !== false && <DayClients settings={settings} date={date} now={now} />}
        {hasClients === false && daysOff.data && (
          <DayProgress
            tracked={tracked}
            target={settings.dailyTargetMinutes}
            isWorkDay={isWeeklyWorkDay && !dayOff}
            dayOff={dayOff}
          />
        )}
        {hasClients === false && !daysOff.data && (
          <p className="w-full max-w-90 min-w-55 flex-1 font-medium tabular-nums">
            {formatDuration(tracked)}
          </p>
        )}
      </div>

      {daysOff.isError && (
        <p role="alert" className="mb-8 text-danger">
          Couldn't load the day off status: {errorMessage(daysOff.error)}
        </p>
      )}

      {isToday && timer.isPending && (
        <p className="mb-7 min-h-80 rounded-card border border-line p-4 text-muted">
          Loading timer…
        </p>
      )}
      {isToday && !timer.isPending && (
        <TimerCard
          running={running}
          now={now}
          timeZone={settings.timezone}
          onSwitch={() => setDialog({ kind: "switch" })}
        />
      )}

      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-3">
        <h3>
          {list.length === 0
            ? "Entries"
            : `${list.length} ${list.length === 1 ? "entry" : "entries"}, ${formatDuration(tracked)}`}
        </h3>
        <div className="flex flex-wrap gap-2">
          {daysOff.data && (
            <DayOffControl key={date} date={date} dayOff={dayOff} isWorkDay={isWeeklyWorkDay} />
          )}
          <button
            type="button"
            className="btn"
            onClick={() => setDialog({ kind: "add", date, entries: entries.data })}
          >
            <PlusIcon />
            Add time
          </button>
        </div>
      </div>

      {entries.isPending && <p className="text-muted">Loading entries…</p>}
      {entries.isError && (
        <p role="alert" className="text-danger">
          Couldn't load entries: {errorMessage(entries.error)}
        </p>
      )}
      {entries.isSuccess && list.length === 0 && (
        <div className="px-6 py-14 text-center text-muted">
          <p className="font-semibold text-ink">
            Nothing tracked {isToday ? "yet today" : "on this day"}
          </p>
          <p>
            {isToday
              ? "Start the timer above, or add time you already worked."
              : "Add time you worked on this day."}
          </p>
        </div>
      )}
      {list.length > 0 && (
        <EntryList
          entries={list}
          now={now}
          timeZone={settings.timezone}
          onEdit={(entry) => setDialog({ kind: "edit", entry })}
        />
      )}

      <EntryDialog mode={dialog} timeZone={settings.timezone} onClose={() => setDialog(null)} />
    </TimesheetPage>
  );
}
