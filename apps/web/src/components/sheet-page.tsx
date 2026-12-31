import { Link, useSearch } from "@tanstack/react-router";
import { createContext, type ReactNode, useContext } from "react";

import { MenuIcon } from "./icons";
import { TaskPanel } from "./task-panel";

export const OpenSidebarContext = createContext<() => void>(() => undefined);

type Props = {
  title: ReactNode;
  tabs?: ReactNode;
  actions?: ReactNode;
  toolbar?: ReactNode;
  hasPanel?: boolean;
  width?: keyof typeof widths;
  children: ReactNode;
};

const widths = {
  page: "mx-auto max-w-245",
  wide: "mx-auto max-w-260",
  full: "h-full",
};

export function SheetPage({
  title,
  tabs,
  actions,
  toolbar,
  hasPanel = true,
  width = "page",
  children,
}: Props) {
  const { task: openTaskKey } = useSearch({ from: "/_app" });
  const openSidebar = useContext(OpenSidebarContext);
  const titleOnPhone = tabs ? "max-sm:grow max-sm:basis-[calc(100%-60px)]" : "";

  return (
    <>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line px-3.5 py-3 sm:px-5 print:hidden">
        <button
          type="button"
          className="btn btn-ghost btn-icon desk:hidden"
          aria-label="Open navigation"
          onClick={openSidebar}
        >
          <MenuIcon />
        </button>
        <h1 className={`flex min-w-0 items-center gap-2.5 text-xl ${titleOnPhone}`}>{title}</h1>
        {tabs}
        {actions && <div className="ml-auto flex flex-wrap gap-2">{actions}</div>}
      </header>
      {toolbar}
      <div className="flex min-h-0 flex-1 print:block">
        <div className="min-h-0 min-w-0 flex-1 overflow-auto px-3.5 pt-4 pb-10 sm:px-5 print:overflow-visible print:p-0">
          <div className={`${widths[width]} print:max-w-none`}>{children}</div>
        </div>
        {hasPanel && openTaskKey && <TaskPanel key={openTaskKey} taskKey={openTaskKey} />}
      </div>
    </>
  );
}

const timesheetTabs = [
  { to: "/day", label: "Day" },
  { to: "/calendar", label: "Calendar" },
  { to: "/report", label: "Report" },
] as const;

export function TimesheetPage({ children }: { children: ReactNode }) {
  return (
    <SheetPage
      title="Timesheet"
      tabs={
        <nav aria-label="Timesheet views" className="flex gap-0.5">
          {timesheetTabs.map((tab) => (
            <Link
              key={tab.to}
              to={tab.to}
              activeOptions={{ exact: true, includeSearch: false }}
              className="tab"
            >
              {tab.label}
            </Link>
          ))}
        </nav>
      }
    >
      {children}
    </SheetPage>
  );
}
