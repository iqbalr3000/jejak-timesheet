import { type Database, type Transaction, users } from "@jejak/db";
import type { SetupRequest } from "@jejak/shared/auth";
import { AppError } from "@jejak/shared/errors";
import { asc, eq, isNotNull, sql } from "drizzle-orm";

import { hashPassword } from "../lib/credentials";
import type { VerifiedAccount } from "../types";

// Arbitrary constant, distinct from the migration lock, so two setups can't both succeed.
const SETUP_LOCK_KEY = 7_302_118_466n;

const alreadyCompleted = () => new AppError("setup_completed", 409, "Setup is already complete");

export async function isSetupCompleted(db: Database | Transaction): Promise<boolean> {
  const [account] = await db
    .select({ id: users.id })
    .from(users)
    .where(isNotNull(users.passwordHash))
    .limit(1);

  return account !== undefined;
}

export async function assertSetupOpen(db: Database): Promise<void> {
  if (await isSetupCompleted(db)) {
    throw alreadyCompleted();
  }
}

export async function completeSetup(
  db: Database,
  input: Omit<SetupRequest, "code">,
  now: Date,
): Promise<VerifiedAccount> {
  const passwordHash = await hashPassword(input.password);

  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(${SETUP_LOCK_KEY})`);

    if (await isSetupCompleted(tx)) {
      throw alreadyCompleted();
    }

    const owner = {
      name: input.name,
      email: input.email,
      passwordHash,
      role: "owner",
      updatedAt: now,
    };
    const [oldest] = await tx
      .select({ id: users.id })
      .from(users)
      .orderBy(asc(users.createdAt))
      .limit(1);

    if (oldest) {
      await tx.update(users).set(owner).where(eq(users.id, oldest.id));
      return { userId: oldest.id, passwordHash };
    }

    const [created] = await tx.insert(users).values(owner).returning({ id: users.id });

    if (!created) {
      throw new Error("owner was not created");
    }

    return { userId: created.id, passwordHash };
  });
}
