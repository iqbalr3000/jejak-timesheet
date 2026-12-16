import type { Database } from "@jejak/db";
import { createMiddleware } from "hono/factory";

import { getDefaultUserId } from "../services/users";
import type { AppEnv } from "../types";

export function currentUser(db: Database) {
  return createMiddleware<AppEnv>(async (c, next) => {
    c.set("userId", await getDefaultUserId(db));
    await next();
  });
}
