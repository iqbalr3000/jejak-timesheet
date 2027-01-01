import { describe, expect, it } from "vitest";

import { followRunningEntry, noteLeftBehind, noteToSave, receiveServerNote } from "./note-sync";

const clean = { local: "old", synced: "old" };
const typing = { entryId: "a", local: "typed", synced: "old" };

describe("followRunningEntry", () => {
  it("starts from the server note of a new timer", () => {
    expect(followRunningEntry(typing, { id: "b", note: "new" }, null)).toEqual({
      entryId: "b",
      local: "new",
      synced: "new",
    });
  });

  it("starts from text that couldn't be saved before, still to be saved", () => {
    expect(followRunningEntry(null, { id: "a", note: "old" }, "typed")).toEqual(typing);
  });

  it("keeps unsaved typing while the same timer is loaded again", () => {
    expect(followRunningEntry(typing, { id: "a", note: "old" }, "typed")).toBe(typing);
    expect(followRunningEntry(typing, { id: "a", note: "from Claude" }, "typed")).toBe(typing);
  });

  it("holds nothing when no timer runs", () => {
    expect(followRunningEntry(typing, null, null)).toBeNull();
  });
});

describe("noteLeftBehind", () => {
  it.each([null, { id: "b" }])("is the unsaved note of the previous timer, now %o", (running) => {
    expect(noteLeftBehind(typing, running)).toEqual({ entryId: "a", note: "typed" });
  });

  it("is nothing while that timer still runs", () => {
    expect(noteLeftBehind(typing, { id: "a" })).toBeNull();
  });

  it("is nothing when everything was saved", () => {
    expect(noteLeftBehind({ entryId: "a", ...clean }, null)).toBeNull();
    expect(noteLeftBehind(null, null)).toBeNull();
  });
});

describe("receiveServerNote", () => {
  it("takes a newer server note when nothing was typed locally", () => {
    expect(receiveServerNote(clean, "from Claude")).toEqual({
      local: "from Claude",
      synced: "from Claude",
    });
  });

  it("keeps the space typed at the end, which the server leaves out", () => {
    const saved = { local: "Fixed the total. ", synced: "Fixed the total. " };

    expect(receiveServerNote(saved, "Fixed the total.")).toBe(saved);
  });

  it("keeps what the user is typing when the server note changes", () => {
    const typing = { local: "old plus typing", synced: "old" };

    expect(receiveServerNote(typing, "from Claude")).toEqual(typing);
  });

  it("changes nothing when the server note is the one already synced", () => {
    expect(receiveServerNote(clean, "old")).toBe(clean);
  });
});

describe("noteToSave", () => {
  it("saves nothing when the note matches the server", () => {
    expect(noteToSave(clean, "old")).toBeNull();
  });

  it("saves the typed note once typing has settled", () => {
    expect(noteToSave({ local: "typed", synced: "old" }, "typed")).toBe("typed");
  });

  it("waits while the debounced value lags behind the typing", () => {
    expect(noteToSave({ local: "typed more", synced: "old" }, "typed")).toBeNull();
  });

  it("does not write back an old note after the server note was adopted", () => {
    const adopted = receiveServerNote(clean, "from Claude");

    expect(noteToSave(adopted, "old")).toBeNull();
  });
});
