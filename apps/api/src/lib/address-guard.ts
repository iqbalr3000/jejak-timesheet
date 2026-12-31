import { isLocalHostname } from "@jejak/shared/env";
import { AppError } from "@jejak/shared/errors";
import { createMiddleware } from "hono/factory";

function parseUrl(value: string): URL | null {
  return URL.canParse(value) ? new URL(value) : null;
}

export function isPublic(publicUrl: string): boolean {
  return !isLocalHostname(new URL(publicUrl).hostname);
}

function isAllowedHost(host: string, publicUrl: string): boolean {
  const { protocol, origin } = new URL(publicUrl);
  const url = parseUrl(`${protocol}//${host}`);

  return url !== null && (url.origin === origin || isLocalHostname(url.hostname));
}

function isAllowedOrigin(origin: string, publicUrl: string): boolean {
  const url = parseUrl(origin);

  if (url === null) {
    return false;
  }

  return url.origin === publicUrl || (!isPublic(publicUrl) && isLocalHostname(url.hostname));
}

export function addressGuard(publicUrl: string) {
  return createMiddleware(async (c, next) => {
    const host = c.req.header("host") ?? "";
    const origin = c.req.header("origin");

    if (!isAllowedHost(host, publicUrl)) {
      throw new AppError("not_found", 404, "Not found");
    }

    if (origin !== undefined && !isAllowedOrigin(origin, publicUrl)) {
      throw new AppError("not_found", 404, "Not found");
    }

    await next();
  });
}
