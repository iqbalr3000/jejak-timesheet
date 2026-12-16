import { AppError } from "@jejak/shared/errors";
import { createMiddleware } from "hono/factory";

const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "[::1]"]);

function hostnameOf(hostHeader: string): string {
  try {
    return new URL(`http://${hostHeader}`).hostname;
  } catch {
    return "";
  }
}

function isLocalOrigin(origin: string): boolean {
  try {
    return LOCAL_HOSTNAMES.has(new URL(origin).hostname);
  } catch {
    return false;
  }
}

export function localOnly() {
  return createMiddleware(async (c, next) => {
    const host = c.req.header("host") ?? "";
    const origin = c.req.header("origin");

    if (!LOCAL_HOSTNAMES.has(hostnameOf(host))) {
      throw new AppError("not_found", 404, "Not found");
    }

    if (origin !== undefined && !isLocalOrigin(origin)) {
      throw new AppError("not_found", 404, "Not found");
    }

    await next();
  });
}
