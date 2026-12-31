import { createDb } from "@jejak/db";
import { AppError } from "@jejak/shared/errors";

import { loadEnv } from "./lib/load-env";
import { createLogger } from "./logger";
import { createOwnerResetLink } from "./services/invites";

const env = loadEnv();
const { db, pool } = createDb(env.DATABASE_URL);

try {
  const link = await createOwnerResetLink({
    db,
    now: () => new Date(),
    publicUrl: env.PUBLIC_URL,
  });

  console.log(`Open this link to set a new password. It works once, until ${link.expiresAt}:`);
  console.log(link.url);
} catch (err) {
  if (err instanceof AppError) {
    console.error(err.message);
  } else {
    createLogger({ level: "error", pretty: false }).error({ err }, "no reset link was created");
  }

  process.exitCode = 1;
} finally {
  await pool.end();
}
