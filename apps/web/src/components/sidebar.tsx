import type { Settings } from "@jejak/shared/settings";
import { Link, useLocation } from "@tanstack/react-router";
import { useEffect, useRef } from "react";

import { Avatar } from "./avatar";
import { LogoIcon, SettingsIcon, TeamIcon, TimesheetIcon } from "./icons";

const timesheetPaths = ["/", "/calendar", "/report"];

type ContentProps = { settings: Settings | undefined; onNavigate?: () => void };

export function SidebarContent({ settings, onNavigate }: ContentProps) {
  const { pathname } = useLocation();
  const name = settings?.name || settings?.email;

  return (
    <>
      <p className="flex items-center gap-2 px-2 pt-1 pb-3 text-lg font-bold">
        <LogoIcon />
        jejak
      </p>
      <nav aria-label="Main" className="flex flex-1 flex-col gap-0.5">
        <Link
          to="/"
          className="side-link"
          aria-current={timesheetPaths.includes(pathname) ? "page" : undefined}
          onClick={onNavigate}
        >
          <TimesheetIcon />
          Timesheet
        </Link>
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

type DrawerProps = { settings: Settings | undefined; isOpen: boolean; onClose: () => void };

export function SidebarDrawer({ settings, isOpen, onClose }: DrawerProps) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    if (isOpen) {
      dialog.current?.showModal();
    } else {
      dialog.current?.close();
    }
  }, [isOpen]);

  useEffect(() => {
    const element = dialog.current;
    const closeOnBackdrop = (event: MouseEvent) => {
      if (event.target === element) {
        onClose();
      }
    };

    // Not on pointerdown: the page would be exposed before the finger lifts and take the tap.
    element?.addEventListener("click", closeOnBackdrop);
    return () => element?.removeEventListener("click", closeOnBackdrop);
  }, [onClose]);

  return (
    <dialog
      ref={dialog}
      aria-label="Navigation"
      onClose={onClose}
      className="m-0 h-dvh max-h-none w-70 max-w-[80vw] bg-frame p-0 text-ink"
    >
      {isOpen && (
        <div className="flex h-full flex-col p-3">
          <SidebarContent settings={settings} onNavigate={onClose} />
        </div>
      )}
    </dialog>
  );
}
