import { titleInput } from "@jejak/shared/entries";
import { type Project, projectName } from "@jejak/shared/projects";
import type { TaskStatus } from "@jejak/shared/task-status";
import { createTaskSchema, MAX_NEW_SUBTASKS } from "@jejak/shared/tasks";
import {
  type ClipboardEvent,
  createContext,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

import { errorMessage } from "@/lib/api";
import { dayMonth } from "@/lib/dates";
import { focusWhenDialogOpens } from "@/lib/focus";
import { useOpenTask } from "@/lib/open-task";
import { useProjects } from "@/lib/project-queries";
import { useSettings } from "@/lib/queries";
import {
  emptyDraft,
  filledSubtasks,
  hasContent,
  keepDraft,
  newSubtaskDraft,
  pasteSubtasks,
  readDraft,
  type SubtaskDraft,
  type TaskDraft,
  toNewTask,
} from "@/lib/task-draft";
import { useCreateTask } from "@/lib/task-queries";
import { countSubtasks, PRIORITY_NAMES, STATUS_NAMES, titlesFromPaste } from "@/lib/tasks";
import { schemaErrors } from "@/lib/validation";

import { AlertBox } from "./alert-box";
import { FieldError } from "./field-error";
import { CloseIcon, DateIcon, PlusIcon } from "./icons";
import { Modal } from "./modal";
import { AssigneeMenu, DueDateMenu, LabelsMenu, PriorityMenu, StatusMenu } from "./task-menus";
import { PersonAvatar, PriorityIcon, StatusIcon, usePersonName } from "./task-parts";
import { useToast } from "./toast";

const TITLE_ID = "new-task-title";

type Start = { projectId?: string; title?: string; status?: TaskStatus };
type OpenNewTask = (start: Start) => { continuesDraft: boolean };

const NewTaskContext = createContext<OpenNewTask | null>(null);

export function NewTaskProvider({ children }: { children: ReactNode }) {
  const userId = useSettings().data?.id;
  const openProjects = (useProjects().data ?? []).filter((project) => !project.archivedAt);
  const [draft, setDraft] = useState<TaskDraft | null>(null);
  const [isContinued, setIsContinued] = useState(false);
  const toast = useToast();

  const change = (next: TaskDraft) => {
    setDraft(next);

    if (userId) {
      keepDraft(userId, next);
    }
  };

  const open: OpenNewTask = ({ projectId, title = "", status = "todo" }) => {
    const firstProject = openProjects[0];

    if (!userId || !firstProject) {
      return { continuesDraft: false };
    }

    const isOpen = (id: string | undefined) => openProjects.some((project) => project.id === id);
    const kept = readDraft(userId);
    const chosen = projectId !== undefined && isOpen(projectId) ? projectId : firstProject.id;
    setIsContinued(kept !== null);
    change(
      kept
        ? { ...kept, projectId: isOpen(kept.projectId) ? kept.projectId : chosen }
        : { ...emptyDraft(chosen, userId), title, status },
    );

    return { continuesDraft: kept !== null };
  };

  const close = () => {
    if (draft && hasContent(draft)) {
      toast({
        message: "Task not created. Your draft is kept.",
        action: { label: "Continue", run: () => open({}) },
      });
    }

    setDraft(null);
  };

  const startOver = () => {
    if (userId && draft) {
      setIsContinued(false);
      change(emptyDraft(draft.projectId, userId));
    }
  };

  const forget = () => {
    if (userId) {
      keepDraft(userId, null);
    }

    setDraft(null);
  };

  return (
    <NewTaskContext value={open}>
      {children}
      <Modal
        titleId={TITLE_ID}
        isOpen={draft !== null}
        onClose={close}
        isWide
        fillsPhone
        closesOnBackdrop
      >
        {draft && (
          <NewTaskForm
            draft={draft}
            projects={openProjects}
            onChange={change}
            onStartOver={isContinued ? startOver : undefined}
            onCancel={close}
            onCreated={forget}
          />
        )}
      </Modal>
    </NewTaskContext>
  );
}

export function useNewTask(): OpenNewTask {
  const open = useContext(NewTaskContext);

  if (!open) {
    throw new Error("useNewTask must be used inside NewTaskProvider");
  }

  return open;
}

type FormProps = {
  draft: TaskDraft;
  projects: Project[];
  onChange: (draft: TaskDraft) => void;
  onStartOver?: () => void;
  onCancel: () => void;
  onCreated: () => void;
};

function pill(isSet: boolean): string {
  return `btn max-w-60 px-2.5 ${isSet ? "" : "text-muted!"}`;
}

function submitLabel(subtaskCount: number): string {
  return subtaskCount === 0 ? "Create task" : `Create task and ${countSubtasks(subtaskCount)}`;
}

function NewTaskForm({ draft, projects, onChange, onStartOver, onCancel, onCreated }: FormProps) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const create = useCreateTask();
  const nameOf = usePersonName();
  const toast = useToast();
  const openTask = useOpenTask();
  const description = useRef<HTMLTextAreaElement>(null);
  const assigneeName = nameOf(draft.assigneeId);
  const set = (patch: Partial<TaskDraft>) => onChange({ ...draft, ...patch });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const task = toNewTask(draft);
    const found = schemaErrors(createTaskSchema, task);

    if (draft.title.trim() === "") {
      found.title = "Give the task a title.";
    }

    setErrors(found);

    if (Object.keys(found).length > 0 || create.isPending) {
      return;
    }

    try {
      const { key, subtaskCount } = await create.mutateAsync({ projectId: draft.projectId, task });
      const extra = subtaskCount > 0 ? ` with ${countSubtasks(subtaskCount)}` : "";
      onCreated();
      toast({
        message: `Created ${key}${extra}`,
        action: { label: "Open", run: () => openTask(key) },
      });
    } catch {
      // Shown above the fields through create.error; the draft stays as it is.
    }
  };

  const submitWithShortcut = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      event.currentTarget.requestSubmit();
    }
  };

  const moveToDescription = (event: KeyboardEvent) => {
    const isPlainEnter = event.key === "Enter" && !event.metaKey && !event.ctrlKey;

    if (isPlainEnter && !event.nativeEvent.isComposing) {
      event.preventDefault();
      description.current?.focus();
    }
  };

  return (
    <form
      onSubmit={(event) => void submit(event)}
      onKeyDown={submitWithShortcut}
      noValidate
      className="grid grid-cols-[minmax(0,1fr)] max-desk:min-h-full max-desk:grid-rows-[auto_1fr_auto]"
    >
      <div className="flex items-center gap-2 px-5 pt-3.5">
        <h2 id={TITLE_ID} className="flex-none">
          New task in
        </h2>
        <select
          aria-label="Project"
          className="btn min-w-0"
          value={draft.projectId}
          onChange={(event) => set({ projectId: event.target.value })}
        >
          {projects.map((project) => (
            <option key={project.id} value={project.id}>
              {projectName(project, projects)}
            </option>
          ))}
        </select>
        <span className="flex-1" />
        {onStartOver && (
          <button type="button" className="btn btn-ghost" onClick={onStartOver}>
            Start over
          </button>
        )}
        <button
          type="button"
          className="btn btn-ghost btn-icon"
          aria-label="Close"
          onClick={onCancel}
        >
          <CloseIcon />
        </button>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] content-start gap-3 px-5 py-3.5">
        {create.error && <AlertBox>{errorMessage(create.error)}</AlertBox>}
        <div className="-mx-2.5">
          <input
            ref={focusWhenDialogOpens}
            id="new-task-name"
            className="plain-field w-full px-2.5 py-1.5 text-xl font-semibold"
            aria-label="Title"
            placeholder="Task title"
            autoComplete="off"
            value={draft.title}
            onChange={(event) => set({ title: event.target.value })}
            onKeyDown={moveToDescription}
            aria-invalid={Boolean(errors.title)}
            aria-describedby={errors.title ? "new-task-name-error" : undefined}
          />
          <FieldError id="new-task-name-error" message={errors.title} />
          <textarea
            ref={description}
            id="new-task-description"
            rows={2}
            className="plain-field block field-sizing-content max-h-[40vh] w-full resize-none px-2.5 py-1.5 leading-relaxed"
            aria-label="Description"
            placeholder="Add a description"
            value={draft.description}
            onChange={(event) => set({ description: event.target.value })}
            aria-invalid={Boolean(errors.description)}
            aria-describedby={errors.description ? "new-task-description-error" : undefined}
          />
          <FieldError id="new-task-description-error" message={errors.description} />
        </div>
        <div className="flex flex-wrap gap-1.5">
          <StatusMenu
            name="the new task"
            value={draft.status}
            onPick={(status) => set({ status })}
            className="btn"
          >
            <StatusIcon status={draft.status} />
            {STATUS_NAMES[draft.status]}
          </StatusMenu>
          <AssigneeMenu
            name="the new task"
            value={draft.assigneeId}
            onPick={(assigneeId) => set({ assigneeId })}
            className={pill(draft.assigneeId !== null)}
          >
            <PersonAvatar name={assigneeName} />
            <span className="min-w-0 truncate">{assigneeName ?? "Unassigned"}</span>
          </AssigneeMenu>
          <DueDateMenu
            name="the new task"
            value={draft.dueDate}
            onPick={(dueDate) => set({ dueDate })}
            className={pill(draft.dueDate !== null)}
          >
            <DateIcon />
            {draft.dueDate ? dayMonth(draft.dueDate) : "Due date"}
          </DueDateMenu>
          <PriorityMenu
            name="the new task"
            value={draft.priority}
            onPick={(priority) => set({ priority })}
            className={pill(draft.priority > 0)}
          >
            <PriorityIcon priority={draft.priority} />
            {draft.priority > 0 ? PRIORITY_NAMES[draft.priority] : "Priority"}
          </PriorityMenu>
          <LabelsMenu
            name="the new task"
            value={draft.labels}
            onPick={(labels) => set({ labels })}
            className={pill(draft.labels.length > 0)}
          >
            <span className="min-w-0 truncate">{draft.labels.join(", ") || "Labels"}</span>
          </LabelsMenu>
        </div>
        <SubtaskRows
          draft={draft}
          error={errors.subtasks && "Use 1 to 200 characters for each, and at most 50 subtasks."}
          onChange={(subtasks) => set({ subtasks })}
        />
      </div>
      <div className="sticky bottom-0 flex flex-wrap items-center justify-end gap-2.5 border-t border-line bg-bg px-5 py-3.5">
        <span className="mr-auto text-sm text-muted pointer-coarse:hidden">⌘ or Ctrl + Enter</span>
        <button type="button" className="btn" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={create.isPending}>
          {create.isPending ? "Creating…" : submitLabel(filledSubtasks(draft).length)}
        </button>
      </div>
    </form>
  );
}

type SubtaskRowsProps = {
  draft: TaskDraft;
  error?: string;
  onChange: (subtasks: SubtaskDraft[]) => void;
};

function SubtaskRows({ draft, error, onChange }: SubtaskRowsProps) {
  const { subtasks } = draft;
  const list = useRef<HTMLUListElement>(null);
  const [focusOn, setFocusOn] = useState<string | null>(null);
  const nameOf = usePersonName();
  const isFull = subtasks.length >= MAX_NEW_SUBTASKS;

  useEffect(() => {
    if (focusOn) {
      list.current?.querySelector<HTMLInputElement>(`[data-row="${focusOn}"]`)?.focus();
      setFocusOn(null);
    }
  }, [focusOn]);

  const changeRow = (id: string, patch: Partial<SubtaskDraft>) =>
    onChange(subtasks.map((subtask) => (subtask.id === id ? { ...subtask, ...patch } : subtask)));

  const addAfter = (position: number) => {
    if (!isFull) {
      const added = newSubtaskDraft();
      onChange(subtasks.toSpliced(position + 1, 0, added));
      setFocusOn(added.id);
    }
  };

  const removeAt = (position: number) => {
    const neighbor = subtasks[position - 1] ?? subtasks[position + 1];
    onChange(subtasks.toSpliced(position, 1));
    setFocusOn(neighbor?.id ?? null);
  };

  const handleKey = (event: KeyboardEvent, position: number) => {
    if (event.nativeEvent.isComposing || event.metaKey || event.ctrlKey) {
      return;
    }

    const isEmpty = subtasks[position]?.title === "";

    if (event.key === "Enter") {
      event.preventDefault();

      if (!isEmpty) {
        addAfter(position);
      }
    }

    if (event.key === "Backspace" && isEmpty) {
      event.preventDefault();
      removeAt(position);
    }
  };

  const paste = (event: ClipboardEvent, position: number) => {
    const titles = titlesFromPaste(event.clipboardData.getData("text"));

    if (titles.length > 1) {
      event.preventDefault();
      const next = pasteSubtasks(subtasks, position, titles);
      onChange(next);
    }
  };

  return (
    <section aria-labelledby="new-task-subtasks">
      <div className="mb-1.5 flex flex-wrap items-baseline gap-x-2.5">
        <h3 id="new-task-subtasks">Subtasks</h3>
        {subtasks.length > 0 && (
          <span className="text-sm text-muted">Enter adds the next one. You can paste a list.</span>
        )}
      </div>
      <div className="rounded-lg border border-line">
        <ul ref={list}>
          {subtasks.map((subtask, position) => {
            const assigneeId =
              subtask.assigneeId === undefined ? draft.assigneeId : subtask.assigneeId;
            const name = `subtask ${position + 1}`;

            return (
              <li
                key={subtask.id}
                className="flex items-center gap-1 border-b border-line py-1 pr-1.5 pl-3"
              >
                <StatusIcon status="todo" />
                <input
                  data-row={subtask.id}
                  className="min-h-9 min-w-0 flex-1 rounded-lg bg-transparent px-1.5 placeholder:text-muted pointer-coarse:min-h-11 pointer-coarse:text-[max(1rem,16px)]"
                  aria-label={`Title of ${name}`}
                  placeholder="Subtask title"
                  autoComplete="off"
                  value={subtask.title}
                  onChange={(event) => changeRow(subtask.id, { title: event.target.value })}
                  onKeyDown={(event) => handleKey(event, position)}
                  onPaste={(event) => paste(event, position)}
                  aria-invalid={error !== undefined && !titleInput.safeParse(subtask.title).success}
                  aria-describedby={error ? "new-task-subtasks-error" : undefined}
                />
                <DueDateMenu
                  name={name}
                  value={subtask.dueDate}
                  onPick={(dueDate) => changeRow(subtask.id, { dueDate })}
                  className="btn btn-ghost min-w-9 flex-none px-1.5 text-sm text-muted"
                >
                  {subtask.dueDate ? dayMonth(subtask.dueDate) : <DateIcon />}
                </DueDateMenu>
                <AssigneeMenu
                  name={name}
                  value={assigneeId}
                  onPick={(picked) => changeRow(subtask.id, { assigneeId: picked })}
                  className="btn btn-ghost btn-icon"
                >
                  <PersonAvatar name={nameOf(assigneeId)} />
                </AssigneeMenu>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  aria-label={`Remove ${name}`}
                  onClick={() => removeAt(position)}
                >
                  <CloseIcon />
                </button>
              </li>
            );
          })}
        </ul>
        <button
          type="button"
          className="btn btn-ghost w-full justify-start text-muted"
          onClick={() => addAfter(subtasks.length - 1)}
          disabled={isFull}
        >
          <PlusIcon />
          Add subtask
        </button>
      </div>
      <FieldError id="new-task-subtasks-error" message={error} />
    </section>
  );
}
