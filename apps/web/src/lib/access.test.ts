import type { Settings } from "@jejak/shared/settings";
import { QueryClient } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { checkAccess, leaveApp, safeRedirectPath, switchAccount } from "./access";
import { acceptSettings } from "./queries";
import { keepText, keepTextsOnlyFor, TIMER_NOTE, unsavedText } from "./unsaved-text";

const settings: Settings = {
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

describe("cached data of the previous account", () => {
  const signedInClient = () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(["settings"], { ...settings, id: "previous" });
    queryClient.setQueryData(["entries"], ["previous person's hours"]);

    return queryClient;
  };

  it("is gone when someone else signs in", () => {
    const queryClient = signedInClient();

    switchAccount(queryClient, settings);

    expect(queryClient.getQueryData(["entries"])).toBeUndefined();
    expect(queryClient.getQueryData(["settings"])).toEqual(settings);
  });

  it("is gone after leaving, and no longer counts as signed in on the way to login", async () => {
    const queryClient = signedInClient();
    let settingsDuringNavigation: unknown = "not navigated";

    await leaveApp(queryClient, async () => {
      settingsDuringNavigation = queryClient.getQueryData(["settings"]);
    });

    expect(settingsDuringNavigation).toBeUndefined();
    expect(queryClient.getQueryData(["entries"])).toBeUndefined();
  });
});

describe("settings that turn out to be someone else's", () => {
  const withData = () => {
    const queryClient = new QueryClient();
    keepTextsOnlyFor(settings.id);
    queryClient.setQueryData(["settings"], settings);
    queryClient.setQueryData(["entries"], ["Ada's hours"]);
    keepText(TIMER_NOTE, "Ada's private draft");

    return queryClient;
  };

  it("drop the cached data and the unsaved texts of the person before", () => {
    const queryClient = withData();

    acceptSettings(queryClient, { ...settings, id: "u2" });

    expect(queryClient.getQueryData(["entries"])).toBeUndefined();
    expect(unsavedText(TIMER_NOTE)).toBeNull();
  });

  it("keep everything when it is still the same person", () => {
    const queryClient = withData();

    acceptSettings(queryClient, { ...settings, name: "Ada L." });

    expect(queryClient.getQueryData(["entries"])).toEqual(["Ada's hours"]);
    expect(unsavedText(TIMER_NOTE)).toBe("Ada's private draft");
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
