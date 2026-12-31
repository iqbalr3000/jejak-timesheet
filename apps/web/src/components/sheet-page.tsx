import { Link } from "@tanstack/react-router";
import { createContext, type ReactNode, useContext } from "react";

import { MenuIcon } from "./icons";

export const OpenSidebarContext = createContext<() => void>(() => undefined);

type Props = { title: string; tabs?: ReactNode; actions?: ReactNode; children: ReactNode };

export function SheetPage({ title, tabs, actions, children }: Props) {
  const openSidebar = useContext(OpenSidebarContext);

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
        <h1 className="text-xl">{title}</h1>
        {tabs}
        {actions && <div className="ml-auto flex flex-wrap gap-2">{actions}</div>}
      </header>
      <div className="min-h-0 flex-1 overflow-auto px-3.5 pt-5 pb-10 sm:px-5 print:overflow-visible print:p-0">
        <div className="mx-auto max-w-245 print:max-w-none">{children}</div>
      </div>
    </>
  );
}

const timesheetTabs = [
  { to: "/", label: "Day" },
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
