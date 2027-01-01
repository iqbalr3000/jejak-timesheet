import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useEffectEvent } from "react";

import { errorMessage, hasErrorCode } from "@/lib/api";
import { useTask } from "@/lib/task-queries";

import { AlertBox } from "./alert-box";
import { CloseIcon, FullPageIcon } from "./icons";
import { TaskMenu, TaskView } from "./task-view";

export function TaskPanel({ taskKey }: { taskKey: string }) {
  const task = useTask(taskKey);
  const isGone = hasErrorCode(task.error, "not_found");
  const shown = isGone ? undefined : task.data;
  const navigate = useNavigate();

  const close = () => {
    document.querySelector<HTMLElement>(`a[href="/tasks/${taskKey}"]:not(aside *)`)?.focus();
    void navigate({ to: ".", search: (current) => ({ ...current, task: undefined }) });
  };

  const closeOnEscape = useEffectEvent((event: KeyboardEvent) => {
    const isForSomethingElse =
      event.defaultPrevented || document.querySelector("dialog[open], :popover-open") !== null;

    if (event.key === "Escape" && !isForSomethingElse) {
      close();
    }
  });

  useEffect(() => {
    const listen = (event: KeyboardEvent) => closeOnEscape(event);
    document.addEventListener("keydown", listen);
    return () => document.removeEventListener("keydown", listen);
  }, []);

  return (
    <aside
      aria-label={taskKey}
      className="w-[min(520px,48vw)] flex-none overflow-auto border-l border-line px-5 pt-2.5 pb-8 max-[1000px]:hidden print:hidden"
    >
      <div className="-mr-2 mb-1 flex justify-end">
        {shown && <TaskMenu task={shown} onDeleted={close} />}
        <Link
          to="/tasks/$ref"
          params={{ ref: taskKey }}
          className="btn btn-ghost btn-icon"
          aria-label="Open as full page"
          title="Open as full page"
        >
          <FullPageIcon />
        </Link>
        <button type="button" className="btn btn-ghost btn-icon" aria-label="Close" onClick={close}>
          <CloseIcon />
        </button>
      </div>
      {shown && <TaskView task={shown} isPage={false} />}
      {!shown && task.isError && (
        <AlertBox>
          {isGone ? "This task doesn't exist. It may have been deleted." : errorMessage(task.error)}
        </AlertBox>
      )}
      {task.isPending && <p className="text-muted">Loading…</p>}
    </aside>
  );
}
