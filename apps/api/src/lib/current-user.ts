import { AppError } from "@jejak/shared/errors";
import type { Context } from "hono";
import { createMiddleware } from "hono/factory";

import { findApiTokenUser } from "../services/api-tokens";
import type { AppEnv, RouteDeps, Viewer } from "../types";
import { findSessionUser } from "./session";

function bearerToken(c: Context): string | undefined {
  return /^Bearer (\S+)$/i.exec(c.req.header("authorization") ?? "")?.[1];
}

async function findViewer(c: Context, deps: RouteDeps): Promise<Viewer | null> {
  const token = bearerToken(c);

  if (token) {
    return findApiTokenUser(deps.db, token, deps.now());
  }

  const user = await findSessionUser(c, deps);
  return user && { ...user, via: null };
}

export function currentUser(deps: RouteDeps) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const viewer = await findViewer(c, deps);

    if (!viewer) {
      throw new AppError("unauthorized", 401, "Sign in to continue");
    }

    c.set("userId", viewer.userId);
    c.set("role", viewer.role);
    c.set("via", viewer.via);
    await next();
  });
}
