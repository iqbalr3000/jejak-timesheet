import type { Entry } from "@jejak/shared/entries";
import { type ClientUsage, isOver, mainClient } from "@jejak/shared/limits";
import type { Settings } from "@jejak/shared/settings";
import { useState } from "react";

import { isWorkDay, todayIn } from "@/lib/dates";
import { useLimits } from "@/lib/limit-queries";
import { useProjects } from "@/lib/project-queries";
import { useDaysOff, useEntries, useRunningTimer, useSettings } from "@/lib/queries";
import {
  type ClientChoice,
  choiceHolds,
  clientIdOf,
  clientName,
  countOver,
  knownClientUsage,
  leftText,
  timeOfLimit,
  trackedByClient,
} from "@/lib/usage";

import { CheckIcon, ChevronDownIcon } from "./icons";
import { Menu, MenuItem } from "./menu";
import { ProgressBar } from "./progress";

const MENU_WIDTH = 460;

export function useHasClients(): boolean | undefined {
  return useProjects().data?.some(({ client }) => client !== null);
}

export function useDayUsage(date: string, now: Date): ClientUsage[] | undefined {
  const settings = useSettings().data;
  const projects = useProjects().data;
  const limits = useLimits().data;
  const entries = useEntries({ from: date, to: date }).data;
  const daysOff = useDaysOff({ from: date, to: date }).data;

  if (!settings || !projects || !limits || !entries || !daysOff) {
    return undefined;
  }

  return knownClientUsage({
    projects,
    limits: limits.filter(({ userId }) => userId === settings.id),
    tracked: trackedByClient(entries, projects, now),
    date,
    isLimitedDay: isWorkDay(date, settings.workDays) && daysOff.length === 0,
  });
}

export function UsageLeft({ usage, client }: { usage: ClientUsage; client?: string }) {
  const { minutes, limit } = usage;
  const text = client ? `${leftText(usage)} for ${client}` : leftText(usage);

  if (minutes === limit) {
    return (
      <span className="inline-flex items-center gap-1 text-done">
        <CheckIcon />
        {text}
      </span>
    );
  }

  return <span className={isOver(usage) ? "font-medium text-warn" : "text-muted"}>{text}</span>;
}

export function RunningUsage({ running, now }: { running: Entry; now: Date }) {
  const settings = useSettings().data;
  const projects = useProjects().data ?? [];
  const usage = useDayUsage(todayIn(settings?.timezone ?? "UTC", now), now);
  const clientId = clientIdOf(projects, running.projectId);
  const ofClient = usage?.find((item) => clientId !== null && item.clientId === clientId);

  return ofClient && ofClient.limit !== null ? (
    <UsageLeft usage={ofClient} client={clientName(projects, clientId)} />
  ) : null;
}

type DayClientsProps = { settings: Settings; date: string; now: Date };

export function DayClients({ settings, date, now }: DayClientsProps) {
  const projectList = useProjects();
  const projects = projectList.data ?? [];
  const limits = useLimits();
  const timer = useRunningTimer().data;
  const usage = useDayUsage(date, now);
  const isToday = date === todayIn(settings.timezone, now);
  const runningId = isToday ? timer?.id : undefined;
  const [choice, setChoice] = useState<ClientChoice | null>(null);

  if (choice && !choiceHolds(choice, date, runningId)) {
    setChoice(null);
  }

  if (!usage) {
    const hasFailed = [projectList, limits].some(({ isFetched, data }) => isFetched && !data);

    return (
      <div className="min-h-16 w-full max-w-95 min-w-55 flex-1">
        {hasFailed && (
          <p role="alert" className="text-danger">
            Couldn't load your daily limits. Reload to try again.
          </p>
        )}
      </div>
    );
  }

  const runningClientId = isToday && timer ? clientIdOf(projects, timer.projectId) : undefined;
  const chosen = choice ? usage.find(({ clientId }) => clientId === choice.clientId) : undefined;
  const shown = chosen ?? mainClient(usage, runningClientId);

  if (!shown) {
    return <p className="w-full max-w-95 min-w-55 flex-1 text-base text-muted">No daily limit</p>;
  }

  const name = clientName(projects, shown.clientId);
  const othersOver = countOver(usage, shown.clientId);
  const choices = (
    <ClientChoices
      usage={usage}
      shown={shown}
      isToday={isToday}
      nameOf={(clientId) => clientName(projects, clientId)}
      onPick={(clientId) => setChoice({ date, runningId, clientId })}
    />
  );

  return (
    <div className="w-full max-w-95 min-w-55 flex-1">
      <div className="flex min-h-9 items-center justify-between gap-2">
        {usage.length > 1 ? (
          <Menu
            label={`Client: ${name}. Choose another`}
            width={MENU_WIDTH}
            className="btn btn-ghost -ml-2 min-w-0 px-2 font-semibold"
            trigger={
              <>
                <span className="min-w-0 truncate">{name}</span>
                <ChevronDownIcon />
              </>
            }
          >
            {choices}
          </Menu>
        ) : (
          <span className="min-w-0 truncate font-semibold">{name}</span>
        )}
        {othersOver > 0 && (
          <Menu
            label={`${othersOver} other ${othersOver === 1 ? "client" : "clients"} over. Show all`}
            width={MENU_WIDTH}
            className="btn btn-ghost -mr-2 flex-none px-2 text-warn!"
            trigger={`${othersOver} other ${othersOver === 1 ? "client" : "clients"} over`}
          >
            {choices}
          </Menu>
        )}
      </div>
      <div className="mb-1.5 flex justify-between gap-2 text-base">
        <span className="font-medium tabular-nums">{timeOfLimit(shown)}</span>
        <UsageLeft usage={shown} />
      </div>
      {shown.limit !== null && (
        <ProgressBar tracked={shown.minutes} target={shown.limit} label={`Limit for ${name}`} />
      )}
    </div>
  );
}

type ChoicesProps = {
  usage: ClientUsage[];
  shown: ClientUsage;
  isToday: boolean;
  nameOf: (clientId: string | null) => string;
  onPick: (clientId: string | null) => void;
};

function ClientChoices({ usage, shown, isToday, nameOf, onPick }: ChoicesProps) {
  const sorted = [...usage].sort(
    (a, b) => b.minutes - a.minutes || nameOf(a.clientId).localeCompare(nameOf(b.clientId)),
  );
  const groups = [
    {
      title: isToday ? "Worked on today" : "Worked on this day",
      items: sorted.filter(({ minutes }) => minutes > 0),
    },
    { title: "No time yet", items: sorted.filter(({ minutes }) => minutes === 0) },
  ].filter(({ items }) => items.length > 0);

  return groups.map(({ title, items }) => (
    <div key={title}>
      <p className="px-2 pt-2 pb-1 text-sm font-semibold text-muted">{title}</p>
      {items.map((item) => (
        <MenuItem
          key={item.clientId ?? ""}
          isChosen={item.clientId === shown.clientId}
          hint={
            <span className="flex flex-col items-end tabular-nums sm:flex-row">
              <span>{timeOfLimit(item)}</span>
              <span className="text-right sm:min-w-32">
                <UsageLeft usage={item} />
              </span>
            </span>
          }
          onSelect={() => onPick(item.clientId)}
        >
          {nameOf(item.clientId)}
        </MenuItem>
      ))}
    </div>
  ));
}
