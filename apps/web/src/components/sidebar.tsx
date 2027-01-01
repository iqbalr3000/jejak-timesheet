import { projectName } from "@jejak/shared/projects";
import type { Settings } from "@jejak/shared/settings";
import { Link, useLocation } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import { useInbox } from "@/lib/event-queries";
import { useProjects } from "@/lib/project-queries";

import { Avatar } from "./avatar";
import { useCloseOnBackdrop } from "./backdrop";
import {
  InboxIcon,
  LogoIcon,
  MyWorkIcon,
  PlusIcon,
  SearchIcon,
  SettingsIcon,
  TeamIcon,
  TimesheetIcon,
} from "./icons";
import { ProjectDot } from "./project-label";

const timesheetPaths = ["/day", "/calendar", "/report"];

type ContentProps = {
  settings: Settings | undefined;
  onNewProject: () => void;
  onSearch: () => void;
  onNavigate?: () => void;
};

function projectKeyIn(pathname: string): string | undefined {
  const [, section, ref] = pathname.split("/");
  return section === "projects" || section === "tasks" ? ref?.split("-")[0] : undefined;
}

export function SidebarContent({ settings, onNewProject, onSearch, onNavigate }: ContentProps) {
  const { pathname } = useLocation();
  const name = settings?.name || settings?.email;

  return (
    <>
      <p className="flex items-center gap-2 px-2 pt-1 pb-3 text-lg font-bold">
        <LogoIcon />
        jejak
      </p>
      <nav aria-label="Main" className="flex min-h-0 flex-1 flex-col gap-0.5">
        <button type="button" className="side-link cursor-pointer" onClick={onSearch}>
          <SearchIcon />
          Search
          <kbd className="ml-auto font-sans text-sm font-normal pointer-coarse:hidden">⌘K</kbd>
        </button>
        <Link
          to="/"
          activeOptions={{ exact: true, includeSearch: false }}
          className="side-link"
          onClick={onNavigate}
        >
          <MyWorkIcon />
          My work
        </Link>
        <Link to="/inbox" className="side-link" onClick={onNavigate}>
          <InboxIcon />
          Inbox
          <UnreadCount />
        </Link>
        <Link
          to="/day"
          className="side-link"
          aria-current={timesheetPaths.includes(pathname) ? "page" : undefined}
          onClick={onNavigate}
        >
          <TimesheetIcon />
          Timesheet
        </Link>
        <ProjectLinks
          viewedProjectKey={projectKeyIn(pathname)}
          isOwner={settings?.role === "owner"}
          onNewProject={onNewProject}
          onNavigate={onNavigate}
        />
        <span className="flex-1" />
        {settings?.role === "owner" && (
          <Link to="/team" className="side-link" onClick={onNavigate}>
            <TeamIcon />
            Team
          </Link>
        )}
        <Link to="/settings" className="side-link" onClick={onNavigate}>
          <SettingsIcon />
          Settings
        </Link>
      </nav>
      {name && (
        <p className="flex items-center gap-2 px-1.5 pt-3 pb-1 font-medium">
          <Avatar name={name} />
          <span className="min-w-0 truncate">{name}</span>
        </p>
      )}
    </>
  );
}

function UnreadCount() {
  const count = useInbox().data?.pages[0]?.unreadCount ?? 0;

  return count === 0 ? null : (
    <span className="ml-auto text-sm font-semibold text-accent tabular-nums">
      {count}
      <span className="sr-only"> unread</span>
    </span>
  );
}

type ProjectLinksProps = {
  viewedProjectKey: string | undefined;
  isOwner: boolean;
  onNewProject: () => void;
  onNavigate?: () => void;
};

function ProjectLinks({ viewedProjectKey, isOwner, onNewProject, onNavigate }: ProjectLinksProps) {
  const projects = useProjects().data ?? [];
  const { pathname, search } = useLocation();
  const view = pathname.startsWith("/projects/") && "view" in search ? search.view : undefined;
  const open = projects.filter((project) => !project.archivedAt);

  return (
    <>
      {projects.length > 0 && (
        <>
          <Link
            to="/projects"
            activeOptions={{ exact: true, includeSearch: false }}
            title="All projects"
            className="mt-3.5 flex min-h-7 flex-none items-center rounded-lg px-2 text-xs font-semibold text-muted hover:text-ink aria-[current=page]:text-ink pointer-coarse:min-h-11"
            onClick={onNavigate}
          >
            Projects
          </Link>
          <ul aria-label="Projects" className="min-h-9 overflow-y-auto">
            {open.map((project) => (
              <li key={project.id}>
                <Link
                  to="/projects/$key"
                  params={{ key: project.key }}
                  search={{ view }}
                  className="side-link"
                  aria-current={project.key === viewedProjectKey ? "page" : undefined}
                  onClick={onNavigate}
                >
                  <span className="grid w-4 flex-none place-items-center">
                    <ProjectDot projects={projects} projectId={project.id} />
                  </span>
                  <span className="min-w-0 truncate" title={projectName(project, projects)}>
                    {projectName(project, projects)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
      {isOwner && (
        <button type="button" className="side-link cursor-pointer" onClick={onNewProject}>
          <PlusIcon />
          New project
        </button>
      )}
    </>
  );
}

type DrawerProps = {
  settings: Settings | undefined;
  isOpen: boolean;
  onNewProject: () => void;
  onSearch: () => void;
  onClose: () => void;
};

export function SidebarDrawer({ settings, isOpen, onNewProject, onSearch, onClose }: DrawerProps) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (isOpen) {
      dialog.current?.showModal();
    } else {
      dialog.current?.close();
    }
  }, [isOpen]);

  useCloseOnBackdrop(dialog);

  return (
    <dialog
      ref={dialog}
      aria-label="Navigation"
      onClose={onClose}
      className="m-0 h-dvh max-h-none w-70 max-w-[80vw] bg-frame p-0 text-ink"
    >
      {isOpen && (
        <div className="flex h-full flex-col p-3">
          <SidebarContent
            settings={settings}
            onNewProject={onNewProject}
            onSearch={onSearch}
            onNavigate={onClose}
          />
        </div>
      )}
    </dialog>
  );
}
