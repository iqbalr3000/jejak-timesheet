import { setupRequestSchema } from "@jejak/shared/auth";
import { AppError } from "@jejak/shared/errors";
import { Hono } from "hono";

import { isSameToken } from "../lib/credentials";
import { startSession } from "../lib/session";
import { zValidate } from "../lib/validate";
import { assertSetupOpen, completeSetup, isSetupCompleted } from "../services/setup";
import { getSettings } from "../services/users";
import type { AppEnv, RouteDeps } from "../types";

export function setupRoutes(deps: RouteDeps, setupCode: string) {
  const { db, now } = deps;

  return new Hono<AppEnv>()
    .get("/", async (c) => c.json({ completed: await isSetupCompleted(db) }))
    .post("/", zValidate("json", setupRequestSchema), async (c) => {
      const { code, ...input } = c.req.valid("json");

      await assertSetupOpen(db);

      if (!isSameToken(code, setupCode)) {
        throw new AppError("invalid_setup_code", 403, "The setup code is not correct");
      }

      const account = await completeSetup(db, input, now());
      await startSession(c, deps, account);

      return c.json(await getSettings(db, account.userId), 201);
    });
}
