import { type Database, users } from "@jejak/db";
import { AppError } from "@jejak/shared/errors";
import { eq } from "drizzle-orm";

import { hashPassword, verifyPassword } from "../lib/credentials";

// Unknown emails are checked against this hash, so response time doesn't reveal which emails exist.
const unknownAccountHash = hashPassword("no account has this password");

export async function verifyLogin(db: Database, email: string, password: string): Promise<string> {
  const [user] = await db
    .select({ id: users.id, passwordHash: users.passwordHash, isActive: users.isActive })
    .from(users)
    .where(eq(users.email, email));
  const isPasswordValid = await verifyPassword(
    password,
    user?.passwordHash ?? (await unknownAccountHash),
  );

  if (!user?.passwordHash || !user.isActive || !isPasswordValid) {
    throw new AppError("invalid_credentials", 401, "Email or password is incorrect");
  }

  return user.id;
}
