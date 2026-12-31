import { type Database, users } from "@jejak/db";
import { AppError } from "@jejak/shared/errors";
import { eq } from "drizzle-orm";

import { hashPassword, verifyPassword } from "../lib/credentials";
import type { VerifiedAccount } from "../types";

// Unknown emails are checked against this hash, so response time doesn't reveal which emails exist.
const unknownAccountHash = hashPassword("no account has this password");

export const invalidCredentials = () =>
  new AppError("invalid_credentials", 401, "Email or password is incorrect");

export async function verifyLogin(
  db: Database,
  email: string,
  password: string,
): Promise<VerifiedAccount> {
  const [user] = await db
    .select({ id: users.id, passwordHash: users.passwordHash, isActive: users.isActive })
    .from(users)
    .where(eq(users.email, email));
  const isPasswordValid = await verifyPassword(
    password,
    user?.passwordHash ?? (await unknownAccountHash),
  );

  if (!user?.passwordHash || !user.isActive || !isPasswordValid) {
    throw invalidCredentials();
  }

  return { userId: user.id, passwordHash: user.passwordHash };
}
