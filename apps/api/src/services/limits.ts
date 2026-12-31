import { clientLimits, clients, type Database, type Transaction, users } from "@jejak/db";
import type { Role } from "@jejak/shared/auth";
import { AppError } from "@jejak/shared/errors";
import { type ClientLimit, limitOn } from "@jejak/shared/limits";
import { localDate } from "@jejak/shared/time";
import { and, asc, count, eq, gt } from "drizzle-orm";

const SINCE_ALWAYS = "1970-01-01";

const limitColumns = {
  userId: clientLimits.userId,
  clientId: clientLimits.clientId,
  validFrom: clientLimits.validFrom,
  dailyMinutes: clientLimits.dailyMinutes,
};

type LimitKey = { userId: string; clientId: string };

export async function listLimits(
  db: Database,
  viewer: { userId: string; role: Role },
): Promise<ClientLimit[]> {
  return db
    .select(limitColumns)
    .from(clientLimits)
    .where(viewer.role === "owner" ? undefined : eq(clientLimits.userId, viewer.userId))
    .orderBy(asc(clientLimits.userId), asc(clientLimits.clientId), asc(clientLimits.validFrom));
}

async function todayOf(tx: Transaction, userId: string, now: Date): Promise<string> {
  const [person] = await tx
    .select({ timezone: users.timezone })
    .from(users)
    .where(eq(users.id, userId))
    .for("no key update");

  if (!person) {
    throw new AppError("not_found", 404, "Person not found");
  }

  return localDate(now, person.timezone);
}

async function assertClientExists(tx: Transaction, clientId: string): Promise<void> {
  const [client] = await tx
    .select({ id: clients.id })
    .from(clients)
    .where(eq(clients.id, clientId));

  if (!client) {
    throw new AppError("not_found", 404, "Client not found");
  }
}

async function writeLimit(
  tx: Transaction,
  { userId, clientId }: LimitKey,
  validFrom: string,
  dailyMinutes: number | null,
  now: Date,
): Promise<ClientLimit> {
  // A row can be ahead of today when the person's timezone has moved west since.
  await tx
    .delete(clientLimits)
    .where(
      and(
        eq(clientLimits.userId, userId),
        eq(clientLimits.clientId, clientId),
        gt(clientLimits.validFrom, validFrom),
      ),
    );

  const [row] = await tx
    .insert(clientLimits)
    .values({ userId, clientId, validFrom, dailyMinutes })
    .onConflictDoUpdate({
      target: [clientLimits.userId, clientLimits.clientId, clientLimits.validFrom],
      set: { dailyMinutes, updatedAt: now },
    })
    .returning(limitColumns);

  if (!row) {
    throw new AppError("internal", 500, "The limit was not saved");
  }

  return row;
}

export async function setLimit(
  db: Database,
  key: LimitKey,
  dailyMinutes: number,
  now: Date,
): Promise<ClientLimit> {
  return db.transaction(async (tx) => {
    const today = await todayOf(tx, key.userId, now);
    await assertClientExists(tx, key.clientId);

    return writeLimit(tx, key, today, dailyMinutes, now);
  });
}

export async function removeLimit(db: Database, key: LimitKey, now: Date): Promise<void> {
  await db.transaction(async (tx) => {
    const today = await todayOf(tx, key.userId, now);
    const history = await tx
      .select(limitColumns)
      .from(clientLimits)
      .where(and(eq(clientLimits.userId, key.userId), eq(clientLimits.clientId, key.clientId)));

    if (limitOn(history, key.clientId, today) === null) {
      throw new AppError("not_found", 404, "This person has no limit for this client");
    }

    await writeLimit(tx, key, today, null, now);
  });
}

export async function copyTargetToFirstClient(tx: Transaction, clientId: string): Promise<void> {
  const [total] = await tx.select({ clients: count() }).from(clients);

  if (total?.clients !== 1) {
    return;
  }

  const [owner] = await tx
    .select({ userId: users.id, dailyMinutes: users.dailyTargetMinutes })
    .from(users)
    .where(eq(users.role, "owner"));

  if (owner) {
    await tx.insert(clientLimits).values({ ...owner, clientId, validFrom: SINCE_ALWAYS });
  }
}
