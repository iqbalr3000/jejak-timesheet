import { type Database, invites, sessions, type UserRow, users } from "@jejak/db";
import type { Person, Role } from "@jejak/shared/auth";
import { EVERYONE } from "@jejak/shared/entries";
import { AppError } from "@jejak/shared/errors";
import { and, asc, eq, isNull } from "drizzle-orm";

import { deleteUnstartedTimer, stopRunningEntry } from "./entries";

const publicColumns = { id: users.id, name: users.name, isActive: users.isActive };
const ownerColumns = {
  ...publicColumns,
  email: users.email,
  role: users.role,
  timezone: users.timezone,
};

type OwnerRow = Pick<UserRow, "id" | "name" | "isActive" | "email" | "role" | "timezone">;

function toOwnerView(row: OwnerRow): Person {
  return { ...row, email: row.email ?? undefined, role: row.role as Role };
}

export async function listPeople(db: Database, viewerRole: Role): Promise<Person[]> {
  if (viewerRole !== "owner") {
    return db.select(publicColumns).from(users).orderBy(asc(users.createdAt));
  }

  const rows = await db.select(ownerColumns).from(users).orderBy(asc(users.createdAt));

  return rows.map(toOwnerView);
}

export async function readablePerson(
  db: Database,
  viewer: { userId: string; role: Role },
  person: string = viewer.userId,
): Promise<string> {
  if (person === viewer.userId) {
    return person;
  }

  if (viewer.role !== "owner") {
    throw new AppError("forbidden", 403, "Only the owner sees other people's hours");
  }

  if (person !== EVERYONE) {
    const [found] = await db.select({ id: users.id }).from(users).where(eq(users.id, person));

    if (!found) {
      throw new AppError("not_found", 404, "Person not found");
    }
  }

  return person;
}

export async function setPersonActive(
  db: Database,
  change: { personId: string; isActive: boolean; changedBy: string },
  now: Date,
): Promise<Person> {
  const { personId, isActive, changedBy } = change;

  if (!isActive && personId === changedBy) {
    throw new AppError("conflict", 409, "You can't deactivate your own account");
  }

  return db.transaction(async (tx) => {
    const [person] = await tx
      .update(users)
      .set({ isActive, updatedAt: now })
      .where(eq(users.id, personId))
      .returning(ownerColumns);

    if (!person) {
      throw new AppError("not_found", 404, "Person not found");
    }

    if (!isActive) {
      await tx.delete(sessions).where(eq(sessions.userId, personId));
      await tx.delete(invites).where(and(eq(invites.userId, personId), isNull(invites.usedAt)));
      await deleteUnstartedTimer(tx, personId, now);
      await stopRunningEntry(tx, personId, now);
    }

    return toOwnerView(person);
  });
}
