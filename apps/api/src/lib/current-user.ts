import { AppError } from "@jejak/shared/errors";
import type { Context } from "hono";
import { createMiddleware } from "hono/factory";

import { findApiTokenUser } from "../services/api-tokens";
import type { AppEnv, RouteDeps } from "../types";
import { findSessionUser } from "./session";

function bearerToken(c: Context): string | undefined {
  return /^Bearer (\S+)$/i.exec(c.req.header("authorization") ?? "")?.[1];
}

export function currentUser(deps: RouteDeps) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const token = bearerToken(c);
    const user = token
      ? await findApiTokenUser(deps.db, token, deps.now())
      : await findSessionUser(c, deps);

    if (!user) {
      throw new AppError("unauthorized", 401, "Sign in to continue");
    }

    c.set("userId", user.userId);
    c.set("role", user.role);
    c.set("usesApiToken", token !== undefined);
    await next();
  });
}
