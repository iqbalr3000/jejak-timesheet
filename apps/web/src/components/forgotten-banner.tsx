import type { Entry } from "@jejak/shared/entries";
import { limitOn } from "@jejak/shared/limits";
import type { Settings } from "@jejak/shared/settings";
import {
  formatDuration,
  isForgottenTimer,
  localDate,
  localTime,
  minutesBetween,
} from "@jejak/shared/time";
import { useState } from "react";

import { errorMessage } from "@/lib/api";
import { zonedToInstant } from "@/lib/dates";
import { startedLabel } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { useLimits } from "@/lib/limit-queries";
import { useProjects } from "@/lib/project-queries";
import { useRunningTimer, useStopTimer } from "@/lib/queries";
import { clientIdOf } from "@/lib/usage";

import { useAnnounceStop } from "./announce-stop";
import { WarnIcon } from "./icons";
import { useRunningEntry } from "./running-entry";

type Props = {
  running: Entry;
  now: Date;
  timeZone: string;
  expectedMinutes: number;
  onKeepRunning: () => void;
};

function defaultEnd(startedAt: Date, now: Date, expectedMinutes: number): Date {
  const expectedEnd = new Date(startedAt.getTime() + expectedMinutes * 60_000);
  return expectedEnd < now ? expectedEnd : now;
}

export function ForgottenTimer({ settings }: { settings: Settings }) {
  const running = useRunningTimer().data ?? null;
  const now = useNow(running ? 1000 : 30_000);
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);

  const projects = useProjects();
  const limits = useLimits();

  if (
    running === null ||
    !projects.isFetched ||
    !limits.isFetched ||
    dismissedFor === running.id ||
    !isForgottenTimer(new Date(running.startedAt), now, settings.timezone)
  ) {
    return null;
  }

  const startedOn = localDate(new Date(running.startedAt), settings.timezone);
  const own = (limits.data ?? []).filter(({ userId }) => userId === settings.id);
  const clientId = clientIdOf(projects.data ?? [], running.projectId);
  const limit = clientId && limitOn(own, clientId, startedOn);

  return (
    <ForgottenBanner
      key={running.id}
      running={running}
      now={now}
      timeZone={settings.timezone}
      expectedMinutes={limit || settings.dailyTargetMinutes}
      onKeepRunning={() => setDismissedFor(running.id)}
    />
  );
}

function ForgottenBanner({ running, now, timeZone, expectedMinutes, onKeepRunning }: Props) {
  const startedAt = new Date(running.startedAt);
  const [end] = useState(() => defaultEnd(startedAt, now, expectedMinutes));
  const [endDate, setEndDate] = useState(() => localDate(end, timeZone));
  const [endTime, setEndTime] = useState(() => localTime(end, timeZone));
  const [error, setError] = useState("");
  const [isStopping, setIsStopping] = useState(false);
  const { saveNote } = useRunningEntry();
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
    setIsStopping(true);
    void saveNote()
      .then(() => stop.mutateAsync(endedAt.toISOString()))
      .then((entry) =>
        announceStop(
          entry,
          `Stopped “${entry.title}” at ${localTime(endedAt, timeZone)} · ${formatDuration(minutesBetween(startedAt, endedAt))}`,
        ),
      )
      .catch((stopError: unknown) => setError(errorMessage(stopError)))
      .finally(() => setIsStopping(false));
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
        {error && (
          <p role="alert" className="mt-2 text-sm text-danger">
            {error}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2 self-end">
        <button
          type="button"
          className="btn btn-primary"
          onClick={stopAtChosenTime}
          disabled={isStopping}
        >
          {isStopping ? "Stopping…" : "Stop at this time"}
        </button>
        <button type="button" className="btn btn-ghost" onClick={onKeepRunning}>
          Keep running
        </button>
      </div>
    </section>
  );
}
