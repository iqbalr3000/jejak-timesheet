import type { Task } from "@jejak/shared/tasks";
import { type KeyboardEvent, type ReactNode, useEffect, useId, useState } from "react";

import { useDebounced } from "@/lib/hooks";
import { useTitles } from "@/lib/queries";
import { useOpenTaskSearch, useOwnTasks } from "@/lib/task-queries";

import { TimesheetIcon } from "./icons";
import { StatusIcon } from "./task-parts";

const SUGGEST_DEBOUNCE_MS = 250;
const MAX_TASKS = 6;
const MAX_TITLES = 4;

type Option = { id: string; content: ReactNode; pick: () => void };

type Props = {
  id: string;
  value: string;
  onValue: (value: string, pastTicket: string) => void;
  onPickTask?: (task: Task) => void;
  onPickFree?: () => void;
  suggestsPastTitles?: boolean;
  isInvalid: boolean;
  errorId?: string;
  ariaLabel?: string;
  placeholder: string;
  opensUp?: boolean;
  noMatch?: string;
};

function useTaskSuggestions(query: string): Task[] | undefined {
  const own = useOwnTasks().data;
  const found = useOpenTaskSearch(query).data;

  return (query === "" ? own : found)?.slice(0, MAX_TASKS);
}

export function WorkField(props: Props) {
  const { id, value, onValue, onPickTask, onPickFree, suggestsPastTitles = false } = props;
  const { noMatch = "No matching task. You can keep what you typed." } = props;
  const popupClass = `absolute inset-x-0 z-40 rounded-card border border-line bg-bg p-1.5 shadow-xl ${props.opensUp ? "bottom-full mb-1.5" : "top-full mt-1.5"}`;
  const listId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const typed = value.trim();
  const query = useDebounced(typed, SUGGEST_DEBOUNCE_MS);
  const tasks = useTaskSuggestions(query);
  const titles = useTitles(query).data ?? [];
  const areSuggestionsCurrent = query === typed;
  const suggestsTasks = onPickTask !== undefined && areSuggestionsCurrent;
  const suggestsTitles = suggestsPastTitles && areSuggestionsCurrent && typed !== "";

  const taskOptions: Option[] = (suggestsTasks && tasks ? tasks : []).map((task) => ({
    id: `${listId}-${task.id}`,
    pick: () => onPickTask?.(task),
    content: (
      <>
        <StatusIcon status={task.status} />
        <span className="flex-none text-sm text-muted tabular-nums">{task.key}</span>
        <span className="min-w-0 truncate font-medium">{task.title}</span>
      </>
    ),
  }));
  const titleOptions: Option[] = (suggestsTitles ? titles : [])
    .filter((suggestion) => suggestion.title !== typed)
    .slice(0, MAX_TITLES)
    .map(({ title, ticket }, index) => ({
      id: `${listId}-title-${index}`,
      pick: () => onValue(title, ticket ?? ""),
      content: (
        <>
          <span className="text-muted">
            <TimesheetIcon />
          </span>
          <span className="min-w-0 truncate">{title}</span>
          <span className="ml-auto flex-none text-sm text-muted">{ticket ?? "Used before"}</span>
        </>
      ),
    }));
  const freeOptions: Option[] =
    onPickFree && typed !== ""
      ? [
          {
            id: `${listId}-free`,
            pick: onPickFree,
            content: <span className="min-w-0 truncate">Start “{typed}” without a task</span>,
          },
        ]
      : [];
  const options = [...taskOptions, ...titleOptions, ...freeOptions];
  const isListShown = isOpen && options.length > 0;
  const foundNothing = suggestsTasks && tasks !== undefined && typed !== "" && options.length === 0;
  const active = options.findIndex((option) => option.id === activeId);
  const activeOption = isListShown ? options[active] : undefined;

  const shownId = activeOption?.id;

  useEffect(() => {
    if (shownId) {
      document.getElementById(shownId)?.scrollIntoView({ block: "nearest" });
    }
  }, [shownId]);

  const type = (next: string) => {
    const past = titles.find((suggestion) => suggestion.title === next);
    onValue(next, past?.ticket ?? "");
    setIsOpen(true);
    setActiveId(null);
  };

  const pick = (option: Option) => {
    setIsOpen(false);
    setActiveId(null);
    option.pick();
  };

  const handleKey = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) {
      return;
    }

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      const from = active < 0 && step < 0 ? options.length : active;
      setIsOpen(true);
      setActiveId(options[Math.max(0, Math.min(options.length - 1, from + step))]?.id ?? null);
    }

    if (event.key === "Enter" && activeOption) {
      event.preventDefault();
      pick(activeOption);
    }

    if (event.key === "Escape" && isListShown) {
      event.preventDefault();
      event.stopPropagation();
      setIsOpen(false);
      setActiveId(null);
    }
  };

  return (
    <div className="relative min-w-0 flex-1">
      <input
        id={id}
        className="field"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={isListShown}
        aria-controls={listId}
        aria-activedescendant={activeOption?.id}
        aria-label={props.ariaLabel}
        aria-invalid={props.isInvalid}
        aria-describedby={props.isInvalid ? props.errorId : undefined}
        placeholder={props.placeholder}
        autoComplete="off"
        value={value}
        onChange={(event) => type(event.target.value)}
        onFocus={() => setIsOpen(true)}
        onClick={() => setIsOpen(true)}
        onBlur={() => setIsOpen(false)}
        onKeyDown={handleKey}
      />
      <div
        id={listId}
        role="listbox"
        aria-label="Suggestions"
        hidden={!isListShown}
        className={`max-h-75 overflow-y-auto ${popupClass}`}
      >
        {options.map((option, index) => (
          <div
            key={option.id}
            id={option.id}
            role="option"
            tabIndex={-1}
            aria-selected={index === active}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => pick(option)}
            onKeyDown={handleKey}
            className={`flex min-h-10 cursor-pointer items-center gap-2.5 rounded-lg px-2 hover:bg-hover pointer-coarse:min-h-11 ${index === active ? "bg-hover" : ""}`}
          >
            {option.content}
          </div>
        ))}
      </div>
      <div role="status">
        {isOpen && foundNothing && (
          <p className={`px-3.5! py-3! text-muted ${popupClass}`}>{noMatch}</p>
        )}
      </div>
    </div>
  );
}
