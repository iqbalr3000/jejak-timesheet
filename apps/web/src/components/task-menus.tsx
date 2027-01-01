import { TASK_STATUSES, type TaskStatus } from "@jejak/shared/task-status";
import { MAX_LABEL_CHOICES, MAX_LABEL_LENGTH, MAX_LABELS } from "@jejak/shared/tasks";
import { type KeyboardEvent, type ReactNode, useState } from "react";

import { usePeople } from "@/lib/account-queries";
import { dayMonth } from "@/lib/dates";
import { useLabels } from "@/lib/task-queries";
import { dueDateChoices, labelChoices, PRIORITY_NAMES, STATUS_NAMES, withLabel } from "@/lib/tasks";

import { Menu, MenuItem, useCloseMenu } from "./menu";
import { PersonAvatar, PriorityIcon, StatusIcon, useToday } from "./task-parts";

type MenuProps<Value> = {
  name: string;
  value: Value;
  onPick: (value: Value) => void;
  className: string;
  children: ReactNode;
};

export function StatusMenu({ name, value, onPick, ...trigger }: MenuProps<TaskStatus>) {
  return (
    <Menu
      label={`Status of ${name}: ${STATUS_NAMES[value]}`}
      title={STATUS_NAMES[value]}
      trigger={trigger.children}
      className={trigger.className}
    >
      {TASK_STATUSES.map((status) => (
        <MenuItem
          key={status}
          icon={<StatusIcon status={status} />}
          isChosen={status === value}
          onSelect={() => onPick(status)}
        >
          {STATUS_NAMES[status]}
        </MenuItem>
      ))}
    </Menu>
  );
}

export function PriorityMenu({ name, value, onPick, ...trigger }: MenuProps<number>) {
  return (
    <Menu
      label={`Priority of ${name}: ${PRIORITY_NAMES[value]}`}
      trigger={trigger.children}
      className={trigger.className}
    >
      {PRIORITY_NAMES.map((priorityName, priority) => (
        <MenuItem
          key={priorityName}
          icon={
            <span className="w-4 flex-none">
              <PriorityIcon priority={priority} />
            </span>
          }
          isChosen={priority === value}
          onSelect={() => onPick(priority)}
        >
          {priorityName}
        </MenuItem>
      ))}
    </Menu>
  );
}

export function AssigneeMenu({ name, value, onPick, ...trigger }: MenuProps<string | null>) {
  const people = usePeople().data ?? [];
  const current = people.find((person) => person.id === value);
  const nameOf = (person: (typeof people)[number]) => person.name || person.email || "Someone";
  const currentName = current ? nameOf(current) : "nobody";
  const choices = people.filter((person) => person.isActive || person.id === value);

  return (
    <Menu
      label={`Assignee of ${name}: ${currentName}`}
      title={current ? currentName : "Unassigned"}
      trigger={trigger.children}
      className={trigger.className}
    >
      <MenuItem
        icon={<PersonAvatar name={null} />}
        isChosen={value === null}
        onSelect={() => onPick(null)}
      >
        Unassigned
      </MenuItem>
      {choices.map((person) => (
        <MenuItem
          key={person.id}
          icon={<PersonAvatar name={nameOf(person)} />}
          isChosen={person.id === value}
          hint={person.isActive ? undefined : "inactive"}
          onSelect={() => onPick(person.id)}
        >
          {nameOf(person)}
        </MenuItem>
      ))}
    </Menu>
  );
}

export function DueDateMenu({ name, value, onPick, ...trigger }: MenuProps<string | null>) {
  return (
    <Menu
      label={`Due date of ${name}: ${value ? dayMonth(value) : "none"}`}
      title="Due date"
      trigger={trigger.children}
      className={trigger.className}
    >
      <DueDateChoices value={value} onPick={onPick} />
    </Menu>
  );
}

function DueDateChoices({ value, onPick }: Pick<MenuProps<string | null>, "value" | "onPick">) {
  const today = useToday();
  const close = useCloseMenu();
  const [typed, setTyped] = useState(value ?? "");

  const pickTyped = () => {
    if (typed) {
      close();
      onPick(typed);
    }
  };

  return (
    <>
      {dueDateChoices(today).map(({ label, date }) => (
        <MenuItem
          key={label}
          hint={dayMonth(date)}
          isChosen={date === value}
          onSelect={() => onPick(date)}
        >
          {label}
        </MenuItem>
      ))}
      <div className="flex gap-1.5 p-1">
        <input
          type="date"
          className="field"
          aria-label="Pick a date"
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          onKeyDown={(event) => onEnter(event, pickTyped)}
        />
        <button type="button" className="btn" onClick={pickTyped} disabled={!typed}>
          Set
        </button>
      </div>
      {value && <MenuItem onSelect={() => onPick(null)}>Remove date</MenuItem>}
    </>
  );
}

function onEnter(event: KeyboardEvent, run: () => void): void {
  if (event.key === "Enter") {
    event.preventDefault();
    run();
  }
}

export function LabelsMenu({ name, value, onPick, ...trigger }: MenuProps<string[]>) {
  return (
    <Menu
      label={`Labels of ${name}: ${value.join(", ") || "none"}`}
      trigger={trigger.children}
      className={trigger.className}
    >
      <LabelChoices value={value} onPick={onPick} />
    </Menu>
  );
}

function LabelChoices({ value, onPick }: Pick<MenuProps<string[]>, "value" | "onPick">) {
  const inUse = useLabels().data ?? [];
  const [typed, setTyped] = useState("");
  const choices = labelChoices([...new Set([...inUse, ...value])]);
  const isFull = value.length >= MAX_LABELS;

  const toggle = (label: string) =>
    onPick(value.includes(label) ? value.filter((item) => item !== label) : [...value, label]);

  const add = () => {
    onPick(withLabel(value, typed, choices));
    setTyped("");
  };

  return (
    <>
      <div className="flex gap-1.5 p-1">
        <input
          className="field"
          aria-label="New label"
          placeholder="New label"
          autoComplete="off"
          maxLength={MAX_LABEL_LENGTH}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          onKeyDown={(event) => onEnter(event, add)}
          disabled={isFull}
        />
        <button
          type="button"
          className="btn"
          onClick={add}
          disabled={isFull || typed.trim() === ""}
        >
          Add
        </button>
      </div>
      {isFull && <p className="px-2 py-1 text-sm text-muted">A task has at most 10 labels.</p>}
      {inUse.length === MAX_LABEL_CHOICES && (
        <p className="px-2 py-1 text-sm text-muted">
          Only the first {MAX_LABEL_CHOICES} labels are listed. Type another one above.
        </p>
      )}
      {choices
        .filter((label) => !isFull || value.includes(label))
        .map((label) => (
          <MenuItem
            key={label}
            isChosen={value.includes(label)}
            staysOpen
            onSelect={() => toggle(label)}
          >
            {label}
          </MenuItem>
        ))}
    </>
  );
}
