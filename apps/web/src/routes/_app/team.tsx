import { createInviteSchema, type InviteLink, type Person } from "@jejak/shared/auth";
import { EVERYONE } from "@jejak/shared/entries";
import type { Settings } from "@jejak/shared/settings";
import { formatDuration, localDate } from "@jejak/shared/time";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";

import { AlertBox } from "@/components/alert-box";
import { Avatar } from "@/components/avatar";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { FormField } from "@/components/form-field";
import { PlusIcon } from "@/components/icons";
import { Modal } from "@/components/modal";
import { PersonLimits, type PersonLimitsProps } from "@/components/person-limits";
import { SecretValue } from "@/components/secret-value";
import { SheetPage } from "@/components/sheet-page";
import { useToast } from "@/components/toast";
import {
  useCreateInvite,
  useCreateResetLink,
  usePendingInvites,
  usePeople,
  useRevokeInvite,
  useSetPersonActive,
} from "@/lib/account-queries";
import { errorMessage } from "@/lib/api";
import { shortDate, todayIn } from "@/lib/dates";
import { totalMinutes } from "@/lib/day-total";
import { useNow } from "@/lib/hooks";
import { useLimits } from "@/lib/limit-queries";
import { useProjects } from "@/lib/project-queries";
import { useEntries, useSettings } from "@/lib/queries";
import { entriesThisWeek, weekOfEveryone } from "@/lib/team-week";
import { schemaErrors } from "@/lib/validation";

export const Route = createFileRoute("/_app/team")({
  component: TeamPage,
});

const INVITE_TITLE_ID = "invite-title";
const RESET_TITLE_ID = "reset-title";

const displayName = (person: Person) => person.name || person.email || "Unnamed";

function TeamPage() {
  const settings = useSettings().data;

  if (!settings) {
    return (
      <SheetPage title="Team">
        <p className="text-muted">Loading…</p>
      </SheetPage>
    );
  }

  if (settings.role !== "owner") {
    return <Navigate to="/" replace />;
  }

  return <Team settings={settings} />;
}

function Team({ settings }: { settings: Settings }) {
  const [isInviting, setIsInviting] = useState(false);

  return (
    <SheetPage
      title="Team"
      actions={
        <button type="button" className="btn btn-primary" onClick={() => setIsInviting(true)}>
          <PlusIcon />
          Invite someone
        </button>
      }
    >
      <PeopleList ownId={settings.id} timeZone={settings.timezone} />
      <PendingInvites timeZone={settings.timezone} />
      <Modal titleId={INVITE_TITLE_ID} isOpen={isInviting} onClose={() => setIsInviting(false)}>
        <InviteForm onDone={() => setIsInviting(false)} />
      </Modal>
    </SheetPage>
  );
}

type TeamHours = PickedHours & { now: Date };
type PickedHours = Pick<PersonLimitsProps, "projects" | "limits" | "entries">;

function useTeamHours(timeZone: string): { data?: TeamHours; error: Error | null } {
  const now = useNow(30_000);
  const projects = useProjects();
  const limits = useLimits();
  const entries = useEntries(weekOfEveryone(todayIn(timeZone, now)), {}, EVERYONE);
  const isLoaded = projects.data && limits.data && entries.data;

  return {
    data: isLoaded && {
      projects: projects.data,
      limits: limits.data,
      entries: entries.data,
      now,
    },
    error: projects.error ?? limits.error ?? entries.error,
  };
}

function PeopleList({ ownId, timeZone }: { ownId: string; timeZone: string }) {
  const people = usePeople();
  const hours = useTeamHours(timeZone);
  const [deactivating, setDeactivating] = useState<Person | null>(null);
  const [reset, setReset] = useState<{ person: Person; link: InviteLink } | null>(null);

  if (people.isError && !people.data) {
    return <AlertBox>{errorMessage(people.error)}</AlertBox>;
  }

  if (!people.data) {
    return <p className="text-muted">Loading…</p>;
  }

  return (
    <>
      {hours.error && <AlertBox>{errorMessage(hours.error)}</AlertBox>}
      {hours.data && (
        <p className="mb-3 text-muted">
          A daily limit belongs to one person and one client. Only time on that client's projects
          counts toward it. Going over is shown, and the timer keeps running.
        </p>
      )}
      <ul className="border-t border-line">
        {people.data.map((person) => (
          <PersonRow
            key={person.id}
            person={person}
            isSelf={person.id === ownId}
            hours={hours.data}
            onDeactivate={() => setDeactivating(person)}
            onResetLink={(link) => setReset({ person, link })}
          />
        ))}
      </ul>
      <DeactivateDialog person={deactivating} onClose={() => setDeactivating(null)} />
      <Modal titleId={RESET_TITLE_ID} isOpen={reset !== null} onClose={() => setReset(null)}>
        {reset && (
          <SecretValue
            titleId={RESET_TITLE_ID}
            title="Password reset link"
            label="Reset link"
            value={reset.link.url}
            onDone={() => setReset(null)}
          >
            For {displayName(reset.person)}. It works once, expires in 7 days and isn't shown again.
            Earlier reset links stop working.
          </SecretValue>
        )}
      </Modal>
    </>
  );
}

function PersonRow({
  person,
  isSelf,
  hours,
  onDeactivate,
  onResetLink,
}: {
  person: Person;
  isSelf: boolean;
  hours: TeamHours | undefined;
  onDeactivate: () => void;
  onResetLink: (link: InviteLink) => void;
}) {
  const timeZone = person.timezone ?? "UTC";
  const weekMinutes =
    hours &&
    totalMinutes(entriesThisWeek(hours.entries, { id: person.id, timeZone }, hours.now), hours.now);
  const createReset = useCreateResetLink();
  const setActive = useSetPersonActive();
  const toast = useToast();
  const name = displayName(person);

  const resetPassword = () =>
    createReset.mutate(person.id, {
      onSuccess: onResetLink,
      onError: (error) => toast({ message: `No link was created. ${errorMessage(error)}` }),
    });

  const reactivate = () =>
    setActive.mutate(
      { id: person.id, isActive: true },
      {
        onSuccess: () => toast({ message: `${name} can sign in again` }),
        onError: (error) => toast({ message: `${name} is still inactive. ${errorMessage(error)}` }),
      },
    );

  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line py-3">
      <Avatar name={name} />
      <div className="min-w-0 flex-[1_1_220px]">
        <p className="flex flex-wrap items-center gap-2 font-medium">
          <span className="wrap-anywhere">{name}</span>
          {isSelf && <span className="font-normal text-muted">(you)</span>}
          {person.role === "owner" && <span className="chip">Owner</span>}
          {!person.isActive && <span className="chip">Inactive</span>}
        </p>
        <p className="text-sm text-muted wrap-anywhere">{person.email}</p>
      </div>
      {weekMinutes !== undefined && (
        <p className="text-muted tabular-nums">{formatDuration(weekMinutes)} this week</p>
      )}
      <div className="-ml-4 flex flex-wrap gap-1 max-sm:w-full sm:ml-0">
        {person.isActive ? (
          <>
            <button
              type="button"
              className="btn btn-ghost"
              aria-label={`Reset password for ${name}`}
              onClick={resetPassword}
              disabled={createReset.isPending}
            >
              {createReset.isPending ? "Creating…" : "Reset password"}
            </button>
            {!isSelf && (
              <button
                type="button"
                className="btn btn-ghost"
                aria-label={`Deactivate ${name}`}
                onClick={onDeactivate}
              >
                Deactivate
              </button>
            )}
          </>
        ) : (
          <button
            type="button"
            className="btn btn-ghost"
            aria-label={`Reactivate ${name}`}
            onClick={reactivate}
            disabled={setActive.isPending}
          >
            {setActive.isPending ? "Reactivating…" : "Reactivate"}
          </button>
        )}
      </div>
      {hours && person.isActive && hours.projects.some(({ client }) => client !== null) && (
        <PersonLimits
          personId={person.id}
          personName={name}
          timeZone={timeZone}
          projects={hours.projects}
          limits={hours.limits}
          entries={hours.entries}
          now={hours.now}
        />
      )}
    </li>
  );
}

function DeactivateDialog({ person, onClose }: { person: Person | null; onClose: () => void }) {
  const setActive = useSetPersonActive();
  const toast = useToast();

  const close = () => {
    setActive.reset();
    onClose();
  };

  const confirm = () => {
    if (!person) {
      return;
    }

    setActive.mutate(
      { id: person.id, isActive: false },
      {
        onSuccess: () => {
          toast({ message: `${displayName(person)} can't sign in anymore` });
          close();
        },
      },
    );
  };

  return (
    <ConfirmDialog
      isOpen={person !== null}
      title={`Deactivate ${person ? displayName(person) : ""}?`}
      confirmLabel="Deactivate"
      pendingLabel="Deactivating…"
      isPending={setActive.isPending}
      error={setActive.error ? errorMessage(setActive.error) : undefined}
      onConfirm={confirm}
      onClose={close}
    >
      They're signed out everywhere, their API tokens stop working, and a running timer stops. Their
      hours stay. You can reactivate them later.
    </ConfirmDialog>
  );
}

function PendingInvites({ timeZone }: { timeZone: string }) {
  const invites = usePendingInvites();
  const revoke = useRevokeInvite();
  const toast = useToast();

  if (invites.isError && !invites.data) {
    return (
      <div className="mt-10">
        <AlertBox>{errorMessage(invites.error)}</AlertBox>
      </div>
    );
  }

  if (!invites.data || invites.data.length === 0) {
    return null;
  }

  const revokeInvite = (id: string, email: string) =>
    revoke.mutate(id, {
      onSuccess: () => toast({ message: `The invite for ${email} no longer works` }),
      onError: (error) => toast({ message: `The invite wasn't revoked. ${errorMessage(error)}` }),
    });

  return (
    <section aria-labelledby="pending-title" className="mt-10">
      <h2 id="pending-title" className="mb-3 text-xl">
        Pending invites
      </h2>
      <ul className="border-t border-line">
        {invites.data.map((invite) => (
          <li
            key={invite.id}
            className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line py-3"
          >
            <div className="min-w-0 flex-[1_1_240px]">
              <p className="font-medium wrap-anywhere">{invite.email}</p>
              <p className="text-sm text-muted">
                Expires {shortDate(localDate(new Date(invite.expiresAt), timeZone))}
              </p>
            </div>
            <button
              type="button"
              className="btn btn-ghost -ml-4 sm:ml-0"
              aria-label={`Revoke the invite for ${invite.email}`}
              onClick={() => revokeInvite(invite.id, invite.email)}
              disabled={revoke.isPending && revoke.variables === invite.id}
            >
              Revoke
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function InviteForm({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string>();
  const create = useCreateInvite();

  if (create.data) {
    return (
      <SecretValue
        titleId={INVITE_TITLE_ID}
        title="Send this link"
        label="Invite link"
        value={create.data.url}
        onDone={onDone}
      >
        To {email.trim()}. It works once, expires in 7 days and isn't shown again.
      </SecretValue>
    );
  }

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = schemaErrors(createInviteSchema, { email });
    setError(found.email);

    if (!found.email) {
      create.mutate(email);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 p-6">
      <div>
        <h2 id={INVITE_TITLE_ID} className="text-xl">
          Invite someone
        </h2>
        <p className="text-muted">They join as a member and see only their own hours.</p>
      </div>
      {create.isError && <AlertBox>{errorMessage(create.error)}</AlertBox>}
      <FormField
        id="invite-email"
        label="Email"
        hint="Jejak doesn't send email. You get a link to send yourself."
        type="email"
        autoComplete="off"
        placeholder="name@company.com"
        value={email}
        onValue={setEmail}
        error={error}
      />
      <div className="flex flex-wrap justify-end gap-3">
        <button type="button" className="btn" onClick={onDone}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={create.isPending}>
          {create.isPending ? "Creating…" : "Create link"}
        </button>
      </div>
    </form>
  );
}
