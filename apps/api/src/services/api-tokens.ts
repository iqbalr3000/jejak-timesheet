import { apiTokens, type Database, users } from "@jejak/db";
import type { ApiToken, CreatedApiToken, Role } from "@jejak/shared/auth";
import { AppError } from "@jejak/shared/errors";
import { and, desc, eq } from "drizzle-orm";

import { generateToken, hashToken } from "../lib/credentials";
import type { SignedInUser } from "../types";

const visibleColumns = {
  id: apiTokens.id,
  name: apiTokens.name,
  createdAt: apiTokens.createdAt,
  lastUsedAt: apiTokens.lastUsedAt,
};

type VisibleRow = { id: string; name: string; createdAt: Date; lastUsedAt: Date | null };

function toApiToken(row: VisibleRow): ApiToken {
  return {
    id: row.id,
    name: row.name,
    createdAt: row.createdAt.toISOString(),
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  };
}

export async function findApiTokenUser(
  db: Database,
  token: string,
  now: Date,
): Promise<SignedInUser | null> {
  const [used] = await db
    .update(apiTokens)
    .set({ lastUsedAt: now })
    .from(users)
    .where(
      and(
        eq(apiTokens.tokenHash, hashToken(token)),
        eq(users.id, apiTokens.userId),
        eq(users.isActive, true),
      ),
    )
    .returning({ userId: users.id, role: users.role });

  return used ? { userId: used.userId, role: used.role as Role } : null;
}

export async function listApiTokens(db: Database, userId: string): Promise<ApiToken[]> {
  const rows = await db
    .select(visibleColumns)
    .from(apiTokens)
    .where(eq(apiTokens.userId, userId))
    .orderBy(desc(apiTokens.createdAt));

  return rows.map(toApiToken);
}

export async function createApiToken(
  db: Database,
  userId: string,
  name: string,
): Promise<CreatedApiToken> {
  const token = generateToken();
  const [row] = await db
    .insert(apiTokens)
    .values({ userId, name, tokenHash: hashToken(token) })
    .returning(visibleColumns);

  if (!row) {
    throw new AppError("internal", 500, "The token was not created");
  }

  return { ...toApiToken(row), token };
}

export async function deleteApiToken(db: Database, userId: string, id: string): Promise<void> {
  const { rowCount } = await db
    .delete(apiTokens)
    .where(and(eq(apiTokens.id, id), eq(apiTokens.userId, userId)));

  if (!rowCount) {
    throw new AppError("not_found", 404, "Token not found");
  }
}
