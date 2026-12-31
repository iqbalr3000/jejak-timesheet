import { AppError } from "@jejak/shared/errors";
import { createMiddleware } from "hono/factory";

import type { AppEnv } from "../types";

export const browserSessionOnly = createMiddleware<AppEnv>(async (c, next) => {
  if (c.get("usesApiToken")) {
    throw new AppError("forbidden", 403, "API tokens can't do this; sign in to Jejak instead");
  }

  await next();
});

export const ownerOnly = createMiddleware<AppEnv>(async (c, next) => {
  if (c.get("role") !== "owner") {
    throw new AppError("forbidden", 403, "Only the owner can do this");
  }

  await next();
});
