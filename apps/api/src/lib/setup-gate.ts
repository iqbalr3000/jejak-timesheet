import type { Database } from "@jejak/db";
import { AppError } from "@jejak/shared/errors";
import { createMiddleware } from "hono/factory";

import { isSetupCompleted } from "../services/setup";

export function setupGate(db: Database) {
  return createMiddleware(async (_c, next) => {
    if (!(await isSetupCompleted(db))) {
      throw new AppError("setup_required", 409, "Create the first account to start using Jejak");
    }

    await next();
  });
}
