import { sessions, users } from "@jejak/db";
import type { Role } from "@jejak/shared/auth";
import { and, eq, gt } from "drizzle-orm";
import type { Context } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";

import { invalidCredentials } from "../services/login";
import { lockUser } from "../services/users";
import type { RouteDeps, SignedInUser, VerifiedAccount } from "../types";
import { generateToken, hashToken } from "./credentials";

export const SESSION_COOKIE = "jejak_session";

const DAY_MS = 24 * 60 * 60 * 1000;
const SESSION_DAYS = 30;

function cookieOptions(publicUrl: string) {
  return {
    httpOnly: true,
    sameSite: "Lax" as const,
    path: "/",
    secure: publicUrl.startsWith("https://"),
  };
}

function setSessionCookie(c: Context, token: string, publicUrl: string): void {
  setCookie(c, SESSION_COOKIE, token, {
    ...cookieOptions(publicUrl),
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  });
}

function expiryFrom(now: Date): Date {
  return new Date(now.getTime() + SESSION_DAYS * DAY_MS);
}

export async function startSession(
  c: Context,
  deps: RouteDeps,
  account: VerifiedAccount,
): Promise<void> {
  const token = generateToken();
  const now = deps.now();

  await deps.db.transaction(async (tx) => {
    const user = await lockUser(tx, account.userId);

    if (!user?.isActive || user.passwordHash !== account.passwordHash) {
      throw invalidCredentials();
    }

    await tx.insert(sessions).values({
      tokenHash: hashToken(token),
      userId: account.userId,
      expiresAt: expiryFrom(now),
      extendedAt: now,
    });
  });
  setSessionCookie(c, token, deps.publicUrl);
}

export async function findSessionUser(c: Context, deps: RouteDeps): Promise<SignedInUser | null> {
  const token = getCookie(c, SESSION_COOKIE);

  if (!token) {
    return null;
  }

  const tokenHash = hashToken(token);
  const now = deps.now();
  const [session] = await deps.db
    .select({ userId: sessions.userId, role: users.role, extendedAt: sessions.extendedAt })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(
      and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now), eq(users.isActive, true)),
    );

  if (!session) {
    return null;
  }

  if (now.getTime() - session.extendedAt.getTime() > DAY_MS) {
    await deps.db
      .update(sessions)
      .set({ expiresAt: expiryFrom(now), extendedAt: now })
      .where(eq(sessions.tokenHash, tokenHash));
    setSessionCookie(c, token, deps.publicUrl);
  }

  return { userId: session.userId, role: session.role as Role };
}

export async function endSession(c: Context, deps: RouteDeps): Promise<void> {
  const token = getCookie(c, SESSION_COOKIE);

  if (token) {
    await deps.db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
  }

  deleteCookie(c, SESSION_COOKIE, cookieOptions(deps.publicUrl));
}
