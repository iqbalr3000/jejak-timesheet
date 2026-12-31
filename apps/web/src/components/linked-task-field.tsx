import { useState } from "react";

import type { LinkedTask } from "@/lib/entry-form";
import { useTask } from "@/lib/task-queries";

import { FieldError } from "./field-error";
import { StatusIcon } from "./task-parts";
import { WorkField } from "./work-field";

export function PickedTask({ taskKey, onRemove }: { taskKey: string; onRemove: () => void }) {
  const task = useTask(taskKey).data;

  return (
    <div>
      <p className="label">Task</p>
      <div className="flex min-h-9 items-center gap-2 rounded-lg border border-field-line pr-1 pl-2.5">
        {task && <StatusIcon status={task.status} />}
        <span className="flex-none text-sm text-muted tabular-nums">{taskKey}</span>
        <span className="min-w-0 flex-1 truncate font-medium">{task?.title}</span>
        <button type="button" className="btn btn-ghost my-0.5" onClick={onRemove}>
          Change
        </button>
      </div>
    </div>
  );
}

type Props = {
  id: string;
  task: LinkedTask | null | undefined;
  onPick: (task: LinkedTask | null) => void;
  error?: string;
};

export function LinkedTaskField({ id, task, onPick, error }: Props) {
  const [query, setQuery] = useState("");

  if (task) {
    return <PickedTask taskKey={task.key} onRemove={() => onPick(null)} />;
  }

  return (
    <div>
      <label htmlFor={id} className="label">
        Task <span className="font-normal text-muted">(optional)</span>
      </label>
      <WorkField
        id={id}
        placeholder="Search a task to link"
        noMatch="No matching task."
        value={query}
        onValue={setQuery}
        onPickTask={(picked) => {
          setQuery("");
          onPick(picked);
        }}
        isInvalid={Boolean(error)}
        errorId={`${id}-error`}
      />
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}
