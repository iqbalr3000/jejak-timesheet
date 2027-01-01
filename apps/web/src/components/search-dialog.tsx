import { projectName } from "@jejak/shared/projects";
import { Link } from "@tanstack/react-router";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";

import { errorMessage } from "@/lib/api";
import { useDebounced } from "@/lib/hooks";
import { useProjects } from "@/lib/project-queries";
import { useSearch } from "@/lib/task-queries";

import { AlertBox } from "./alert-box";
import { Modal } from "./modal";
import { ProjectDot } from "./project-label";
import { StatusIcon, TaskLink } from "./task-parts";

const TITLE_ID = "search-title";
const SEARCH_DEBOUNCE_MS = 200;
const resultClass =
  "flex min-h-10 items-center gap-2.5 rounded-lg px-2 hover:bg-hover focus-visible:bg-hover pointer-coarse:min-h-11";

type Props = { isOpen: boolean; onOpen: () => void; onClose: () => void };

export function SearchDialog({ isOpen, onOpen, onClose }: Props) {
  useEffect(() => {
    const openWithShortcut = (event: globalThis.KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();

        if (!document.querySelector("dialog[open]")) {
          onOpen();
        }
      }
    };

    document.addEventListener("keydown", openWithShortcut);
    return () => document.removeEventListener("keydown", openWithShortcut);
  }, [onOpen]);

  return (
    <Modal titleId={TITLE_ID} isOpen={isOpen} onClose={onClose} closesOnBackdrop>
      <SearchForm onClose={onClose} />
    </Modal>
  );
}

function SearchForm({ onClose }: { onClose: () => void }) {
  const [typed, setTyped] = useState("");
  const box = useRef<HTMLDivElement>(null);

  const moveFocus = (event: KeyboardEvent<HTMLDivElement>) => {
    const links = [...(box.current?.querySelectorAll("a") ?? [])];
    const input = box.current?.querySelector("input");
    const current = links.indexOf(document.activeElement as HTMLAnchorElement);

    if (event.key === "ArrowDown") {
      event.preventDefault();
      links[Math.min(current + 1, links.length - 1)]?.focus();
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      (current > 0 ? links[current - 1] : input)?.focus();
    }

    if (event.key === "Enter" && event.target === input) {
      event.preventDefault();
      links[0]?.click();
    }
  };

  return (
    <div
      ref={box}
      role="toolbar"
      aria-label="Search"
      onKeyDown={moveFocus}
      className="grid grid-cols-1 gap-2 p-5"
    >
      <h2 id={TITLE_ID} className="sr-only">
        Search
      </h2>
      <input
        type="search"
        className="field"
        aria-label="Search tasks and projects"
        placeholder="Search tasks and projects"
        autoComplete="off"
        value={typed}
        onChange={(event) => setTyped(event.target.value)}
      />
      <div className="min-h-50">
        <SearchResults query={typed.trim()} onPick={onClose} />
      </div>
    </div>
  );
}

function SearchResults({ query, onPick }: { query: string; onPick: () => void }) {
  const projects = useProjects().data ?? [];
  const debounced = useDebounced(query, SEARCH_DEBOUNCE_MS);
  const search = useSearch(debounced);

  if (search.isError) {
    return <AlertBox>{errorMessage(search.error)}</AlertBox>;
  }

  if (!search.data || debounced !== query) {
    return <p className="p-2 text-muted">Searching…</p>;
  }

  if (search.data.projects.length + search.data.tasks.length === 0) {
    return (
      <p role="status" className="p-2 text-muted">
        Nothing found. Try a task number such as SHOP-20.
      </p>
    );
  }

  return (
    <ul>
      {search.data.projects.map((project) => (
        <li key={project.id}>
          <Link
            to="/projects/$key"
            params={{ key: project.key }}
            className={resultClass}
            onClick={onPick}
          >
            <span className="grid w-4 flex-none place-items-center">
              <ProjectDot projects={projects} projectId={project.id} />
            </span>
            <span className="min-w-0 truncate font-medium">{projectName(project, projects)}</span>
            <span className="flex-none text-muted">Project</span>
          </Link>
        </li>
      ))}
      {search.data.tasks.map((task) => (
        <li key={task.id}>
          <TaskLink taskKey={task.key} className={resultClass} onOpen={onPick}>
            <StatusIcon status={task.status} />
            <span className="flex-none text-sm text-muted tabular-nums">{task.key}</span>
            <span className="min-w-0 truncate font-medium">{task.title}</span>
          </TaskLink>
        </li>
      ))}
    </ul>
  );
}
