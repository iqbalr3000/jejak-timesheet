import { type Database, invites, sessions, type Transaction, users } from "@jejak/db";
import type {
  AcceptInvite,
  InviteKind,
  InviteLink,
  InvitePreview,
  PendingInvite,
} from "@jejak/shared/auth";
import { AppError } from "@jejak/shared/errors";
import { and, asc, eq, gt, isNotNull, isNull, sql } from "drizzle-orm";

import { generateToken, hashPassword, hashToken } from "../lib/credentials";
import { isPgViolation, PG_UNIQUE_VIOLATION } from "../lib/pg-error";
import type { RouteDeps, VerifiedAccount } from "../types";
import { lockUser } from "./users";

const LINK_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

// Arbitrary constant that keeps these per-email locks apart from other advisory locks.
const INVITE_LOCK_CLASS = 7_302_118;

type LinkDeps = Pick<RouteDeps, "db" | "now" | "publicUrl">;

const inviteInvalid = () =>
  new AppError("invite_invalid", 410, "This link has expired or was already used");

const accountExists = () =>
  new AppError("conflict", 409, "Someone with this email already has an account");

const isUsable = (token: string, now: Date) =>
  and(eq(invites.tokenHash, hashToken(token)), isNull(invites.usedAt), gt(invites.expiresAt, now));

async function issueLink(
  tx: Transaction,
  deps: LinkDeps,
  invite: { kind: InviteKind; email: string; userId: string | null; createdBy: string },
): Promise<InviteLink> {
  const token = generateToken();
  const expiresAt = new Date(deps.now().getTime() + LINK_LIFETIME_MS);

  await tx
    .delete(invites)
    .where(
      and(eq(invites.kind, invite.kind), eq(invites.email, invite.email), isNull(invites.usedAt)),
    );
  await tx.insert(invites).values({ ...invite, tokenHash: hashToken(token), expiresAt });

  return { url: `${deps.publicUrl}/invite/${token}`, expiresAt: expiresAt.toISOString() };
}

export async function createInvite(
  deps: LinkDeps,
  email: string,
  createdBy: string,
): Promise<InviteLink> {
  return deps.db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(${INVITE_LOCK_CLASS}::int, hashtext(${email}))`,
    );
    const [existing] = await tx.select({ id: users.id }).from(users).where(eq(users.email, email));

    if (existing) {
      throw accountExists();
    }

    return issueLink(tx, deps, { kind: "invite", email, userId: null, createdBy });
  });
}

export async function createResetLink(
  deps: LinkDeps,
  userId: string,
  createdBy: string,
): Promise<InviteLink> {
  return deps.db.transaction(async (tx) => {
    const person = await lockUser(tx, userId);

    if (!person?.email) {
      throw new AppError("not_found", 404, "Person not found");
    }

    if (!person.isActive) {
      throw new AppError("conflict", 409, "Reactivate this account before resetting its password");
    }

    return issueLink(tx, deps, { kind: "password_reset", email: person.email, userId, createdBy });
  });
}

export async function createOwnerResetLink(deps: LinkDeps): Promise<InviteLink> {
  const [owner] = await deps.db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, "owner"), isNotNull(users.passwordHash)));

  if (!owner) {
    throw new AppError("not_found", 404, "There is no owner account yet");
  }

  return createResetLink(deps, owner.id, owner.id);
}

export async function listPendingInvites(db: Database, now: Date): Promise<PendingInvite[]> {
  const rows = await db
    .select({
      id: invites.id,
      email: invites.email,
      createdAt: invites.createdAt,
      expiresAt: invites.expiresAt,
    })
    .from(invites)
    .where(and(eq(invites.kind, "invite"), isNull(invites.usedAt), gt(invites.expiresAt, now)))
    .orderBy(asc(invites.createdAt));

  return rows.map((row) => ({
    ...row,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
  }));
}

export async function revokeInvite(db: Database, id: string): Promise<void> {
  const { rowCount } = await db
    .delete(invites)
    .where(and(eq(invites.id, id), eq(invites.kind, "invite"), isNull(invites.usedAt)));

  if (!rowCount) {
    throw new AppError("not_found", 404, "Invite not found");
  }
}

export async function previewInvite(
  db: Database,
  token: string,
  now: Date,
): Promise<InvitePreview> {
  const [invite] = await db
    .select({ kind: invites.kind, email: invites.email, name: users.name })
    .from(invites)
    .leftJoin(users, eq(users.id, invites.userId))
    .where(isUsable(token, now));

  if (!invite) {
    throw inviteInvalid();
  }

  return { ...invite, kind: invite.kind as InviteKind };
}

async function createMember(
  tx: Transaction,
  email: string,
  name: string,
  passwordHash: string,
): Promise<string> {
  const [member] = await tx
    .insert(users)
    .values({ email, name, passwordHash })
    .returning({ id: users.id });

  if (!member) {
    throw new AppError("internal", 500, "The account was not created");
  }

  return member.id;
}

async function replacePassword(
  tx: Transaction,
  userId: string,
  passwordHash: string,
  now: Date,
): Promise<string> {
  const [person] = await tx
    .update(users)
    .set({ passwordHash, updatedAt: now })
    .where(and(eq(users.id, userId), eq(users.isActive, true)))
    .returning({ id: users.id });

  if (!person) {
    throw inviteInvalid();
  }

  await tx.delete(sessions).where(eq(sessions.userId, person.id));

  return person.id;
}

export async function acceptInvite(
  db: Database,
  token: string,
  input: AcceptInvite,
  now: Date,
): Promise<VerifiedAccount> {
  const { kind } = await previewInvite(db, token, now);
  const name = input.name ?? "";

  if (kind === "invite" && !name) {
    throw new AppError("validation_failed", 400, "Invalid request", [
      { path: ["name"], message: "Enter a name" },
    ]);
  }

  const passwordHash = await hashPassword(input.password);

  try {
    const userId = await db.transaction(async (tx) => {
      // Deactivating and issuing a link lock the user before the invite, so this must too.
      const [target] = await tx
        .select({ userId: invites.userId })
        .from(invites)
        .where(isUsable(token, now));

      if (target?.userId) {
        await lockUser(tx, target.userId);
      }

      const [invite] = await tx
        .update(invites)
        .set({ usedAt: now })
        .where(isUsable(token, now))
        .returning({ email: invites.email, userId: invites.userId });

      if (!invite) {
        throw inviteInvalid();
      }

      return invite.userId
        ? replacePassword(tx, invite.userId, passwordHash, now)
        : createMember(tx, invite.email, name, passwordHash);
    });

    return { userId, passwordHash };
  } catch (error) {
    if (isPgViolation(error, PG_UNIQUE_VIOLATION, "users_email_unique")) {
      throw accountExists();
    }

    throw error;
  }
}
