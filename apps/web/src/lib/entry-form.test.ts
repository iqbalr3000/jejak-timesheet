import { describe, expect, it } from "vitest";

import { type EntryFormState, editChanges } from "./entry-form";

const JAKARTA = "Asia/Jakarta";

const loaded: EntryFormState = {
  title: "Fix retry",
  ticket: "BSK-412",
  note: "",
  date: "2026-12-16",
  start: "13:40",
  end: "14:10",
};

describe("editChanges", () => {
  it("leaves the stored times alone when only the text changes", () => {
    const changes = editChanges(loaded, { ...loaded, note: "Added tests" }, JAKARTA);

    expect(changes).toEqual({ title: "Fix retry", ticket: "BSK-412", note: "Added tests" });
  });

  it("sends only the end when only the end changes", () => {
    const changes = editChanges(loaded, { ...loaded, end: "14:30" }, JAKARTA);

    expect(changes.startedAt).toBeUndefined();
    expect(changes.endedAt).toBe("2026-12-16T07:30:00.000Z");
  });

  it("sends only the start when only the start changes", () => {
    const changes = editChanges(loaded, { ...loaded, start: "13:45" }, JAKARTA);

    expect(changes.startedAt).toBe("2026-12-16T06:45:00.000Z");
    expect(changes.endedAt).toBeUndefined();
  });

  it("sends both times when the date changes", () => {
    const changes = editChanges(loaded, { ...loaded, date: "2026-12-15" }, JAKARTA);

    expect([changes.startedAt, changes.endedAt]).toEqual([
      "2026-12-15T06:40:00.000Z",
      "2026-12-15T07:10:00.000Z",
    ]);
  });

  it("puts an end earlier than the start on the next day", () => {
    const changes = editChanges(loaded, { ...loaded, start: "23:50", end: "00:20" }, JAKARTA);

    expect(changes.endedAt).toBe("2026-12-16T17:20:00.000Z");
  });
});
