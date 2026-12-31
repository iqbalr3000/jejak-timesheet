import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { checkAccess, safeRedirectPath } from "./access";

const settings = {
  id: "u1",
  email: "ada@jejak.test",
  role: "owner",
  name: "Ada",
  client: "",
  dailyTargetMinutes: 240,
  workDays: [1, 2, 3, 4, 5],
  timezone: "Asia/Jakarta",
  theme: "system",
};

const fetchMock = vi.fn<typeof fetch>();
const respond = (status: number, body: unknown) =>
  fetchMock.mockResolvedValueOnce(Response.json(body, { status }));
const respondWithError = (status: number, code: string) =>
  respond(status, { error: { code, message: "…" } });

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("checkAccess", () => {
  it("asks the server once while signed in", async () => {
    const queryClient = new QueryClient();
    respond(200, settings);

    expect(await checkAccess(queryClient)).toBe("signed_in");
    expect(await checkAccess(queryClient)).toBe("signed_in");

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    [401, "unauthorized", "signed_out"],
    [409, "setup_required", "setup_required"],
    [500, "internal", "unknown"],
  ])("reads %i %s as %s", async (status, code, expected) => {
    respondWithError(status, code);

    expect(await checkAccess(new QueryClient())).toBe(expected);
  });

  it("doesn't mistake an unreachable server for being signed out", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));

    expect(await checkAccess(new QueryClient())).toBe("unknown");
  });
});

describe("safeRedirectPath", () => {
  it.each(["/", "/report?preset=month", "/?date=2026-12-16", "/calendar#top"])(
    "keeps the app's own path %s",
    (path) => {
      expect(safeRedirectPath(path)).toBe(path);
    },
  );

  it.each([
    undefined,
    "",
    "report",
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "/\t/evil.example",
    "/\n/evil.example",
    "javascript:alert(1)",
  ])("goes home instead of %j", (path) => {
    expect(safeRedirectPath(path)).toBe("/");
  });
});
