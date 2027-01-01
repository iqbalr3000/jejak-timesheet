import { ticketInput } from "@jejak/shared/entries";
import { TASK_STATUSES, taskStatusSchema } from "@jejak/shared/task-status";
import type { TaskDetail } from "@jejak/shared/tasks";
import { type ChangeEvent, type ReactNode, useState } from "react";

import { usePeople } from "@/lib/account-queries";
import { usePatchTask } from "@/lib/task-queries";
import { PRIORITY_NAMES, STATUS_NAMES } from "@/lib/tasks";

import { SavedField } from "./saved-field";
import { useTaskActions } from "./task-actions";
import { LabelsMenu } from "./task-menus";
import { Labels } from "./task-parts";

const FIRST_TYPED_YEAR = "2000";
const control = "plain-field min-h-8.5 w-full px-1.5 hover:bg-surface pointer-coarse:min-h-11";

function Property({
  name,
  htmlFor,
  children,
}: {
  name: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid min-h-8.5 grid-cols-[96px_minmax(0,1fr)] items-center">
      {htmlFor ? (
        <label htmlFor={htmlFor} className="text-muted">
          {name}
        </label>
      ) : (
        <span className="text-muted">{name}</span>
      )}
      {children}
    </div>
  );
}

type Props = { task: TaskDetail; onSaved: () => void };

export function TaskProperties({ task, onSaved }: Props) {
  const actions = useTaskActions();
  const patchTask = usePatchTask();
  const people = usePeople().data ?? [];
  const assignable = people.filter((person) => person.isActive || person.id === task.assigneeId);
  const idOf = (field: string) => `${field}-${task.id}`;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-0.5">
      <Property name="Status" htmlFor={idOf("status")}>
        <select
          id={idOf("status")}
          className={control}
          value={task.status}
          onChange={(event) =>
            actions.changeStatus(task, taskStatusSchema.parse(event.target.value))
          }
        >
          {TASK_STATUSES.map((status) => (
            <option key={status} value={status}>
              {STATUS_NAMES[status]}
            </option>
          ))}
        </select>
      </Property>
      <Property name="Assignee" htmlFor={idOf("assignee")}>
        <select
          id={idOf("assignee")}
          className={control}
          value={task.assigneeId ?? ""}
          onChange={(event) => actions.assign(task, event.target.value || null)}
        >
          <option value="">Unassigned</option>
          {assignable.map((person) => (
            <option key={person.id} value={person.id}>
              {person.name || person.email || "Someone"}
              {person.isActive ? "" : " (inactive)"}
            </option>
          ))}
        </select>
      </Property>
      <Property name="Priority" htmlFor={idOf("priority")}>
        <select
          id={idOf("priority")}
          className={control}
          value={task.priority}
          onChange={(event) => actions.setPriority(task, Number(event.target.value))}
        >
          {PRIORITY_NAMES.map((name, priority) => (
            <option key={name} value={priority}>
              {name}
            </option>
          ))}
        </select>
      </Property>
      <Property name="Due date" htmlFor={idOf("due")}>
        <DueDateInput
          id={idOf("due")}
          value={task.dueDate}
          onChange={(dueDate) => actions.setDueDate(task, dueDate)}
        />
      </Property>
      <Property name="Client ticket" htmlFor={idOf("ticket")}>
        <SavedField
          id={idOf("ticket")}
          label="Client ticket"
          name={`The client ticket of ${task.key}`}
          className="min-h-8.5 px-1.5 py-1.5"
          value={task.clientTicket ?? ""}
          placeholder={
            task.parentClientTicket
              ? `${task.parentClientTicket}, from ${task.parent?.key}`
              : "None"
          }
          onSave={(clientTicket, expected) =>
            patchTask.mutateAsync({
              task,
              patch: { clientTicket, expected: { clientTicket: expected } },
            })
          }
          onSaved={onSaved}
          validate={(ticket) =>
            ticketInput.safeParse(ticket).success ? undefined : "No spaces, up to 50 characters."
          }
        />
      </Property>
      <Property name="Labels">
        <div className="flex flex-wrap items-center gap-1 pl-1.5">
          <Labels labels={task.labels} />
          <LabelsMenu
            name={task.key}
            value={task.labels}
            onPick={(labels) => actions.setLabels(task, labels)}
            className="btn btn-ghost px-1.5 pointer-coarse:min-w-11"
          >
            {task.labels.length > 0 ? "Edit" : "Add"}
          </LabelsMenu>
        </div>
      </Property>
    </div>
  );
}

type DueDateInputProps = {
  id: string;
  value: string | null;
  onChange: (dueDate: string | null) => void;
};

function DueDateInput({ id, value, onChange }: DueDateInputProps) {
  const [typed, setTyped] = useState<string | null>(null);

  // While a year is typed, the browser reports 0002, 0020 and 0202 as complete dates.
  const change = (event: ChangeEvent<HTMLInputElement>) => {
    const date = event.target.value;

    if (date >= FIRST_TYPED_YEAR) {
      setTyped(null);
      onChange(date);
    } else {
      setTyped(date);
    }
  };

  const leave = (event: ChangeEvent<HTMLInputElement>) => {
    if (typed === "" && !event.target.validity.badInput) {
      onChange(null);
    }

    setTyped(null);
  };

  return (
    <input
      id={id}
      type="date"
      className={control}
      value={typed ?? value ?? ""}
      onChange={change}
      onBlur={leave}
    />
  );
}
