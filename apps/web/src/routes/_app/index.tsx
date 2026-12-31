import type { Entry } from "@jejak/shared/entries";
import type { Settings } from "@jejak/shared/settings";
import {
  addDays,
  entryMinutes,
  formatDuration,
  isDateString,
  isForgottenTimer,
} from "@jejak/shared/time";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";

import { DayOffControl } from "@/components/day-off-control";
import { type DialogMode, EntryDialog } from "@/components/entry-dialog";
import { EntryList } from "@/components/entry-list";
import { ForgottenBanner } from "@/components/forgotten-banner";
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from "@/components/icons";
import { DayProgress } from "@/components/progress";
import { TimerCard } from "@/components/timer-card";
import { isWorkDay, longDate, todayIn } from "@/lib/dates";
import { useNow } from "@/lib/hooks";
import { useDaysOff, useEntries, useRunningTimer, useSettings } from "@/lib/queries";

const searchSchema = z.object({
  date: z.string().refine(isDateString).optional().catch(undefined),
});

export const Route = createFileRoute("/_app/")({
  validateSearch: searchSchema,
  component: DayPage,
});

function DayPage() {
  const settings = useSettings().data;

  if (!settings) {
    return <p className="text-muted">Loading…</p>;
  }

  return <DayView settings={settings} />;
}

function totalMinutes(entries: Entry[], now: Date): number {
  return entries.reduce(
    (sum, entry) =>
      sum +
      entryMinutes(
        {
          startedAt: new Date(entry.startedAt),
          endedAt: entry.endedAt ? new Date(entry.endedAt) : null,
        },
        now,
      ),
    0,
  );
}

function DayView({ settings }: { settings: Settings }) {
  const running = useRunningTimer().data ?? null;
  const now = useNow(running ? 1000 : 30_000);
  const today = todayIn(settings.timezone, now);
  const date = Route.useSearch().date ?? today;
  const isToday = date === today;
  const entries = useEntries({ from: date, to: date });
  const daysOff = useDaysOff({ from: date, to: date });
  const dayOff = daysOff.data?.[0];
  const isWeeklyWorkDay = isWorkDay(date, settings.workDays);
  const navigate = useNavigate({ from: "/" });
  const [dialog, setDialog] = useState<DialogMode | null>(null);
  const [dismissedBannerFor, setDismissedBannerFor] = useState<string | null>(null);
  const list = entries.data ?? [];
  const tracked = totalMinutes(list, now);
  const goTo = (target: string) =>
    navigate({ search: { date: target === today ? undefined : target } });

  const showBanner =
    running !== null &&
    dismissedBannerFor !== running.id &&
    isForgottenTimer(new Date(running.startedAt), now, settings.timezone);

  return (
    <>
      {showBanner && (
        <ForgottenBanner
          key={running.id}
          running={running}
          now={now}
          timeZone={settings.timezone}
          dailyTargetMinutes={settings.dailyTargetMinutes}
          onKeepRunning={() => setDismissedBannerFor(running.id)}
        />
      )}

      <div className="mb-8 flex flex-wrap items-end justify-between gap-5">
        <div>
          <div className="mb-1.5 flex flex-wrap items-center gap-1">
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
          <h1 className="text-3xl leading-tight sm:text-4xl">
            {isToday ? "Today" : longDate(date)}
          </h1>
          <p className="text-muted">
            {isToday ? `${longDate(date)} ${date.slice(0, 4)}` : date.slice(0, 4)}
          </p>
        </div>
        {daysOff.data ? (
          <DayProgress
            tracked={tracked}
            target={settings.dailyTargetMinutes}
            isWorkDay={isWeeklyWorkDay && !dayOff}
            dayOff={dayOff}
          />
        ) : (
          <p className="w-full max-w-90 min-w-55 flex-1 font-medium tabular-nums">
            {formatDuration(tracked)}
          </p>
        )}
      </div>

      {daysOff.isError && (
        <p role="alert" className="mb-8 text-danger">
          Couldn't load the day off status: {daysOff.error.message}
        </p>
      )}

      {isToday && (
        <TimerCard
          running={running}
          now={now}
          timeZone={settings.timezone}
          onSwitch={() => setDialog({ kind: "switch" })}
        />
      )}

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl">
          {list.length === 0
            ? "Entries"
            : `${list.length} ${list.length === 1 ? "entry" : "entries"}`}
        </h2>
        <div className="flex flex-wrap gap-2">
          {daysOff.data && (
            <DayOffControl key={date} date={date} dayOff={dayOff} isWorkDay={isWeeklyWorkDay} />
          )}
          <button type="button" className="btn" onClick={() => setDialog({ kind: "add", date })}>
            <PlusIcon />
            Add time
          </button>
        </div>
      </div>

      {entries.isPending && <p className="text-muted">Loading entries…</p>}
      {entries.isError && (
        <p role="alert" className="text-danger">
          Couldn't load entries: {entries.error.message}
        </p>
      )}
      {entries.isSuccess && list.length === 0 && (
        <div className="rounded-card border border-dashed border-line px-6 py-10 text-center text-muted">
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
    </>
  );
}
