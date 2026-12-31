import type { Entry } from "@jejak/shared/entries";
import type { Settings } from "@jejak/shared/settings";
import {
  formatDuration,
  isForgottenTimer,
  localDate,
  localTime,
  minutesBetween,
} from "@jejak/shared/time";
import { useState } from "react";

import { zonedToInstant } from "@/lib/dates";
import { startedLabel } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { useRunningTimer, useStopTimer } from "@/lib/queries";

import { useAnnounceStop } from "./announce-stop";
import { WarnIcon } from "./icons";

type Props = {
  running: Entry;
  now: Date;
  timeZone: string;
  dailyTargetMinutes: number;
  onKeepRunning: () => void;
};

function defaultEnd(startedAt: Date, now: Date, dailyTargetMinutes: number): Date {
  const afterTarget = new Date(startedAt.getTime() + dailyTargetMinutes * 60_000);
  return afterTarget < now ? afterTarget : now;
}

export function ForgottenTimer({ settings }: { settings: Settings }) {
  const running = useRunningTimer().data ?? null;
  const now = useNow(running ? 1000 : 30_000);
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);

  if (
    running === null ||
    dismissedFor === running.id ||
    !isForgottenTimer(new Date(running.startedAt), now, settings.timezone)
  ) {
    return null;
  }

  return (
    <ForgottenBanner
      key={running.id}
      running={running}
      now={now}
      timeZone={settings.timezone}
      dailyTargetMinutes={settings.dailyTargetMinutes}
      onKeepRunning={() => setDismissedFor(running.id)}
    />
  );
}

function ForgottenBanner({ running, now, timeZone, dailyTargetMinutes, onKeepRunning }: Props) {
  const startedAt = new Date(running.startedAt);
  const [end] = useState(() => defaultEnd(startedAt, now, dailyTargetMinutes));
  const [endDate, setEndDate] = useState(() => localDate(end, timeZone));
  const [endTime, setEndTime] = useState(() => localTime(end, timeZone));
  const [error, setError] = useState("");
  const stop = useStopTimer();
  const announceStop = useAnnounceStop();

  const stopAtChosenTime = () => {
    const endedAt = zonedToInstant(endDate, endTime, timeZone);

    if (endedAt <= startedAt) {
      setError("The end must be after the start.");
      return;
    }

    if (endedAt > now) {
      setError("The end can't be in the future.");
      return;
    }

    setError("");
    stop.mutate(endedAt.toISOString(), {
      onSuccess: (entry) =>
        announceStop(
          entry,
          `Stopped “${entry.title}” at ${localTime(endedAt, timeZone)} · ${formatDuration(minutesBetween(startedAt, endedAt))}`,
        ),
      onError: (stopError) => setError(stopError.message),
    });
  };

  return (
    <section
      aria-label="Timer still running"
      className="mb-6 flex flex-wrap items-start gap-4 rounded-card border border-warn bg-warn-soft p-4"
    >
      <span className="text-warn">
        <WarnIcon />
      </span>
      <div className="min-w-0 flex-[1_1_260px]">
        <p>
          <span role="alert">
            <strong className="text-warn">Still running?</strong> “{running.title}” has been running
            since {startedLabel(startedAt, now, timeZone)}
          </span>{" "}
          ({formatDuration(minutesBetween(startedAt, now))}).
        </p>
        <div className="mt-2.5 flex flex-wrap gap-3">
          <div className="w-40">
            <label htmlFor="forgot-date" className="label">
              End date
            </label>
            <input
              id="forgot-date"
              type="date"
              className="field"
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
            />
          </div>
          <div className="w-32">
            <label htmlFor="forgot-time" className="label">
              End time
            </label>
            <input
              id="forgot-time"
              type="time"
              className="field"
              value={endTime}
              onChange={(event) => setEndTime(event.target.value)}
            />
          </div>
        </div>
        {error && <p className="mt-2 text-sm text-danger">{error}</p>}
      </div>
      <div className="flex flex-wrap gap-2 self-end">
        <button
          type="button"
          className="btn btn-primary"
          onClick={stopAtChosenTime}
          disabled={stop.isPending}
        >
          {stop.isPending ? "Stopping…" : "Stop at this time"}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onKeepRunning}>
          Keep running
        </button>
      </div>
    </section>
  );
}
