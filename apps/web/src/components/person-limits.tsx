import type { Entry } from "@jejak/shared/entries";
import { type ClientLimit, limitOn } from "@jejak/shared/limits";
import type { Client, Project } from "@jejak/shared/projects";
import { MAX_DAILY_TARGET_MINUTES, MIN_DAILY_TARGET_MINUTES } from "@jejak/shared/settings";
import { formatDuration, localDate } from "@jejak/shared/time";
import { type KeyboardEvent, useState } from "react";

import { errorMessage } from "@/lib/api";
import { useSaveLimit } from "@/lib/limit-queries";
import { clientsOf } from "@/lib/projects";
import { trackedByClient } from "@/lib/usage";

import { UsageLeft } from "./client-usage";
import { FieldError } from "./field-error";
import { CloseIcon, PlusIcon } from "./icons";
import { Menu, MenuItem } from "./menu";
import { ProgressBar } from "./progress";
import { useToast } from "./toast";
import { useUndoable } from "./undo";

const NEW_LIMIT_MINUTES = 240;
const FEW_LIMITS = 4;
const SHOWN_WHEN_MANY = 3;

export type PersonLimitsProps = {
  personId: string;
  personName: string;
  timeZone: string;
  projects: Project[];
  limits: ClientLimit[];
  entries: Entry[];
  now: Date;
};

export function PersonLimits(props: PersonLimitsProps) {
  const { personId, personName, timeZone, projects, limits, entries, now } = props;
  const [showsAll, setShowsAll] = useState(false);
  const save = useSaveLimit();
  const undoable = useUndoable();
  const toast = useToast();
  const today = localDate(now, timeZone);
  const own = limits.filter(({ userId }) => userId === personId);
  const todayEntries = entries.filter(
    (entry) =>
      entry.userId === personId && localDate(new Date(entry.startedAt), timeZone) === today,
  );
  const tracked = new Map(
    trackedByClient(todayEntries, projects, now).map(({ clientId, minutes }) => [
      clientId,
      minutes,
    ]),
  );
  const clients = clientsOf(projects).map((client) => ({
    client,
    limit: limitOn(own, client.id, today),
    minutes: tracked.get(client.id) ?? 0,
  }));
  const limited = clients
    .flatMap((item) => (item.limit === null ? [] : [{ ...item, limit: item.limit }]))
    .sort((a, b) => b.minutes - a.minutes);
  const unlimited = clients.filter(({ limit }) => limit === null);
  const isLong = limited.length > FEW_LIMITS;
  const shown = isLong && !showsAll ? limited.slice(0, SHOWN_WHEN_MANY) : limited;

  const change = async (client: Client, from: number | null, to: number | null) => {
    const key = { userId: personId, clientId: client.id };
    await save.mutateAsync({ ...key, dailyMinutes: to });
    toast({
      message:
        to === null
          ? `Removed the ${client.name} limit for ${personName}`
          : `${personName} now has ${formatDuration(to)} a day at ${client.name}`,
      undo: undoable(() => save.mutateAsync({ ...key, dailyMinutes: from })),
    });
  };

  const changeOrExplain = (client: Client, from: number | null, to: number | null) =>
    void change(client, from, to).catch((error: unknown) =>
      toast({ message: `The limit wasn't changed. ${errorMessage(error)}` }),
    );

  return (
    <div className="w-full sm:pl-9">
      {limited.length === 0 && <p className="text-muted">No daily limits.</p>}
      <ul>
        {shown.map(({ client, limit, minutes }) => (
          <LimitRow
            key={client.id}
            client={client}
            personId={personId}
            personName={personName}
            limit={limit}
            minutes={minutes}
            isSaving={save.isPending}
            onSave={(dailyMinutes) => change(client, limit, dailyMinutes)}
            onRemove={() => changeOrExplain(client, limit, null)}
          />
        ))}
      </ul>
      <div className="-ml-3 flex flex-wrap">
        {isLong && (
          <button
            type="button"
            className="btn btn-ghost"
            aria-expanded={showsAll}
            onClick={() => setShowsAll((current) => !current)}
          >
            {showsAll ? "Show fewer" : `Show ${limited.length - SHOWN_WHEN_MANY} more clients`}
          </button>
        )}
        {unlimited.length > 0 && (
          <Menu
            label={`Add a client limit for ${personName}`}
            className="btn btn-ghost"
            trigger={
              <>
                <PlusIcon />
                Add client limit
              </>
            }
          >
            {unlimited.map(({ client }) => (
              <MenuItem
                key={client.id}
                onSelect={() => {
                  setShowsAll(true);
                  changeOrExplain(client, null, NEW_LIMIT_MINUTES);
                }}
              >
                {client.name}
              </MenuItem>
            ))}
          </Menu>
        )}
      </div>
    </div>
  );
}

type LimitRowProps = {
  client: Client;
  personId: string;
  personName: string;
  limit: number;
  minutes: number;
  isSaving: boolean;
  onSave: (dailyMinutes: number) => Promise<void>;
  onRemove: () => void;
};

function LimitRow(props: LimitRowProps) {
  const { client, personId, personName, limit, minutes, isSaving, onSave, onRemove } = props;
  const [typed, setTyped] = useState<string | null>(null);
  const [error, setError] = useState<string>();
  const usage = { clientId: client.id, minutes, limit, hasLimitSet: true };
  const errorId = `limit-error-${client.id}-${personId}`;

  const save = async () => {
    if (typed === null) {
      return;
    }

    const dailyMinutes = Math.round(Number(typed) * 60);

    if (!(dailyMinutes >= MIN_DAILY_TARGET_MINUTES && dailyMinutes <= MAX_DAILY_TARGET_MINUTES)) {
      setError("Enter 0.5 to 24 hours.");
      return;
    }

    setError(undefined);

    try {
      if (dailyMinutes !== limit) {
        await onSave(dailyMinutes);
      }

      setTyped(null);
    } catch (failure) {
      setError(errorMessage(failure));
    }
  };

  const remove = () => {
    if (!isSaving) {
      setTyped(null);
      setError(undefined);
      onRemove();
    }
  };

  const saveOnEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter") {
      event.currentTarget.blur();
    }
  };

  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-5 gap-y-1 py-1.5 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)_auto]">
      <span className="min-w-0 wrap-anywhere">{client.name}</span>
      <div className="max-sm:col-span-2 max-sm:row-start-2">
        <ProgressBar
          tracked={minutes}
          target={limit}
          label={`${personName} today at ${client.name}`}
        />
        <p className="mt-1 text-sm tabular-nums">
          <span className="text-muted">{formatDuration(minutes)} today, </span>
          <UsageLeft usage={usage} />
        </p>
      </div>
      <div className="flex items-center gap-2">
        <input
          type="number"
          inputMode="decimal"
          min="0.5"
          max="24"
          step="0.5"
          className="field w-18! tabular-nums"
          aria-label={`Daily limit for ${personName} at ${client.name}, in hours`}
          value={typed ?? String(limit / 60)}
          onChange={(event) => setTyped(event.target.value)}
          onBlur={() => void save()}
          onKeyDown={saveOnEnter}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
        />
        <span className="text-muted max-sm:hidden">hours a day</span>
        <button
          type="button"
          className="btn btn-ghost btn-icon"
          aria-label={`Remove the ${client.name} limit for ${personName}`}
          aria-disabled={isSaving}
          onMouseDown={(event) => event.preventDefault()}
          onClick={remove}
        >
          <CloseIcon />
        </button>
      </div>
      {error && (
        <div className="col-span-full">
          <FieldError id={errorId} message={error} />
        </div>
      )}
    </li>
  );
}
