import { AppError } from "@jejak/shared/errors";
import { createMiddleware } from "hono/factory";

import type { AppEnv, RouteDeps } from "../types";
import { findSessionUserId } from "./session";

export function currentUser(deps: RouteDeps) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const userId = await findSessionUserId(c, deps);

    if (!userId) {
      throw new AppError("unauthorized", 401, "Sign in to continue");
    }

    c.set("userId", userId);
    await next();
  });
}
