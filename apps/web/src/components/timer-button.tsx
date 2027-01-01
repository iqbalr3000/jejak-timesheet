import type { Task } from "@jejak/shared/tasks";

import { useRunningTimer } from "@/lib/queries";

import { PlayIcon, StopIcon } from "./icons";
import { useRunningEntry } from "./running-entry";
import { useTaskActions } from "./task-actions";

export function useIsTimerOn(taskId: string): boolean {
  return useRunningTimer().data?.taskId === taskId;
}

type Props = { task: Task; hasText?: boolean };

export function TimerButton({ task, hasText = false }: Props) {
  const isOn = useIsTimerOn(task.id);
  const { stop, isStopping } = useRunningEntry();
  const { start, isStarting } = useTaskActions();
  const label = isOn ? "Stop timer" : "Start timer";
  const look = isOn ? "btn-primary" : hasText ? "" : "btn-ghost";

  return (
    <button
      type="button"
      className={`btn relative z-1 ${look} ${hasText ? "" : "btn-icon"}`}
      aria-label={hasText ? undefined : `${label} on ${task.key}`}
      title={hasText ? undefined : label}
      onClick={() => (isOn ? stop() : start(task))}
      disabled={isOn ? isStopping : isStarting}
    >
      {isOn ? <StopIcon /> : <PlayIcon />}
      {hasText && label}
    </button>
  );
}
