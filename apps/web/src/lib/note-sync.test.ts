import { describe, expect, it } from "vitest";

import { noteToSave, receiveServerNote } from "./note-sync";

const clean = { local: "old", synced: "old" };

describe("receiveServerNote", () => {
  it("takes a newer server note when nothing was typed locally", () => {
    expect(receiveServerNote(clean, "from Claude")).toEqual({
      local: "from Claude",
      synced: "from Claude",
    });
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
