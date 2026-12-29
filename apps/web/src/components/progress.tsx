import { type DayOff, dayOffLabel } from "@jejak/shared/days-off";
import { formatDuration } from "@jejak/shared/time";

import { CheckIcon } from "./icons";

export function TargetStatus({ tracked, target }: { tracked: number; target: number }) {
  const diff = tracked - target;

  if (diff < 0) {
    return <span className="text-muted">{formatDuration(-diff)} to go</span>;
  }

  return (
    <span className="flex items-center gap-1 text-accent">
      <CheckIcon />
      {diff > 0 ? `+${formatDuration(diff)} over` : "Target met"}
    </span>
  );
}

export function ProgressBar({
  tracked,
  target,
  label,
}: {
  tracked: number;
  target: number;
  label: string;
}) {
  const percent = Math.min(100, (tracked / target) * 100);
  const reached = tracked >= target;

  return (
    <div
      className="h-2 overflow-hidden rounded-full border border-line bg-surface"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={target}
      aria-valuenow={tracked}
    >
      <div
        className={`h-full rounded-full ${reached ? "bg-accent" : "bg-muted"}`}
        style={{ width: `${percent}%` }}
      />
    </div>
  );
}

export function DayProgress({
  tracked,
  target,
  isWorkDay,
  dayOff,
}: {
  tracked: number;
  target: number;
  isWorkDay: boolean;
  dayOff?: DayOff;
}) {
  if (!isWorkDay) {
    return (
      <div className="flex w-full max-w-90 min-w-55 flex-1 justify-between gap-2 font-medium">
        <span className="tabular-nums">{formatDuration(tracked)}</span>
        <span className="min-w-0 text-right break-words text-muted">
          {dayOff ? dayOffLabel(dayOff) : "No target (day off)"}
        </span>
      </div>
    );
  }

  return (
    <div className="w-full max-w-90 min-w-55 flex-1">
      <div className="mb-1.5 flex justify-between gap-2 font-medium">
        <span className="tabular-nums">
          {formatDuration(tracked)} / {formatDuration(target)}
        </span>
        <TargetStatus tracked={tracked} target={target} />
      </div>
      <ProgressBar tracked={tracked} target={target} label="Tracked versus daily target" />
    </div>
  );
}
