import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "./api";
import {
  addToDraft,
  dropText,
  endSending,
  entryNoteId,
  forgetUnsavedTexts,
  keepText,
  keptText,
  moveDraftToEntry,
  replaceSavedText,
  reportProblem,
  saveKeptText,
  sendKeptText,
  startSending,
  subscribeToTexts,
  TIMER_NOTE,
  textNotOnItsWay,
  unsavedEntryNotes,
  unsavedText,
} from "./unsaved-text";

const ID = "title-1";

function pendingSave() {
  let resolve = () => {};
  let reject = (_error: Error) => {};
  const answer = new Promise<void>((onSaved, onFailed) => {
    resolve = onSaved;
    reject = onFailed;
  });
  const save = vi.fn((_text: string) => answer);

  return { save, resolve, reject };
}

const rules = { saved: "Login", validate: () => undefined };

afterEach(forgetUnsavedTexts);

describe("unsavedEntryNotes", () => {
  it("lists the notes of entries, and no other kept text", () => {
    keepText(ID, "A title");
    keepText(entryNoteId("a"), "Typed");
    keepText(entryNoteId("b"), "Refused");
    reportProblem(entryNoteId("b"), "Refused", new ApiError("forbidden", 403, "Ask the owner"));

    expect(unsavedEntryNotes()).toEqual([
      { entryId: "a", note: "Typed", problem: undefined },
      { entryId: "b", note: "Refused", problem: "Ask the owner" },
    ]);
  });
});

describe("moveDraftToEntry", () => {
  it("gives the new timer what was typed while it was starting", () => {
    keepText(TIMER_NOTE, "first and more typed");

    moveDraftToEntry("a", "first");

    expect(unsavedText(entryNoteId("a"))).toBe("first and more typed");
    expect(unsavedText(TIMER_NOTE)).toBeNull();
  });

  it("leaves nothing to save when the timer started with the whole draft", () => {
    keepText(TIMER_NOTE, "first");

    moveDraftToEntry("a", "first");

    expect(unsavedText(entryNoteId("a"))).toBeNull();
    expect(unsavedText(TIMER_NOTE)).toBeNull();
  });
});

describe("addToDraft", () => {
  it.each([
    ["is the draft when there was none", null, "Returned"],
    ["comes after a draft that was waiting", "My draft", "My draft\n\nReturned"],
    ["isn't repeated", "Returned", "Returned"],
  ])("a returned note %s", (_what, draft, expected) => {
    if (draft !== null) {
      keepText(TIMER_NOTE, draft);
    }

    addToDraft("Returned");

    expect(unsavedText(TIMER_NOTE)).toBe(expected);
  });
});

describe("a text that was changed elsewhere meanwhile", () => {
  const conflict = new ApiError("conflict", 409, "It was changed elsewhere meanwhile.");

  it("stays, marked as a conflict, until a choice is made", async () => {
    keepText(ID, "Mine", "Login");

    await saveKeptText(ID, { ...rules, save: () => Promise.reject(conflict) });

    expect(keptText(ID)).toMatchObject({ text: "Mine", base: "Login", hasConflict: true });
  });

  it("remembers the value the typing started from, not a later one", () => {
    keepText(ID, "M", "Login");
    keepText(ID, "Mine", "Theirs");

    expect(keptText(ID)?.base).toBe("Login");
  });

  it("can replace the newer value afterwards", async () => {
    keepText(ID, "Mine", "Login");
    await saveKeptText(ID, { ...rules, save: () => Promise.reject(conflict) });

    replaceSavedText(ID, "Theirs");

    expect(keptText(ID)).toMatchObject({ text: "Mine", base: "Theirs" });
    expect(keptText(ID)?.hasConflict).toBeFalsy();
  });

  it("remembers a text that was sent but never answered, also while typing on", async () => {
    keepText(ID, "First", "Login");
    await saveKeptText(ID, { ...rules, save: () => Promise.reject(new TypeError("Offline")) });

    keepText(ID, "First and more", "Login");

    expect(keptText(ID)).toMatchObject({ base: "Login", maybeSaved: "First" });
  });

  it("knows that a refused text was not saved", async () => {
    const refusal = new ApiError("forbidden", 403, "Ask the owner");
    keepText(ID, "First", "Login");

    await saveKeptText(ID, { ...rules, save: () => Promise.reject(refusal) });

    expect(keptText(ID)?.maybeSaved).toBeUndefined();
  });

  it("compares the next version with the one this browser just saved", async () => {
    const { save, resolve } = pendingSave();
    keepText(ID, "Mine", "Login");
    const saving = saveKeptText(ID, { ...rules, save });

    keepText(ID, "Mine too", "Login");
    resolve();
    await saving;

    expect(keptText(ID)?.base).toBe("Mine");
  });
});

describe("reportProblem", () => {
  it("says nothing about a text that changed since", () => {
    keepText(ID, "Newer");
    reportProblem(ID, "Older", new Error("Couldn't reach the server"));

    expect(keptText(ID)?.problem).toBeUndefined();
  });
});

describe("sendKeptText", () => {
  const validate = () => undefined;

  it("sends nothing more until the first answer is there, whatever was typed", async () => {
    const { save, resolve } = pendingSave();
    keepText(ID, "Hi");

    const first = sendKeptText(ID, { validate, send: save });
    keepText(ID, "Hi!");
    const second = await sendKeptText(ID, { validate, send: save });
    resolve();

    expect(second).toEqual({ outcome: "unchanged" });
    expect(await first).toEqual({ outcome: "saved" });
    expect(save.mock.calls).toEqual([["Hi"]]);
  });

  it("sends the same words again as a second comment", async () => {
    const { save, resolve } = pendingSave();
    keepText(ID, "Hi");
    const first = sendKeptText(ID, { validate, send: save });
    keepText(ID, "Hi!");
    resolve();
    await first;

    keepText(ID, "Hi");
    await sendKeptText(ID, { validate, send: save });

    expect(save.mock.calls).toEqual([["Hi"], ["Hi"]]);
  });

  it("can send again after a failure, with the text still there", async () => {
    const { save, reject } = pendingSave();
    keepText(ID, "Hi");

    const first = sendKeptText(ID, { validate, send: save });
    reject(new Error("Couldn't reach the server"));
    await first;
    const send = vi.fn((_text: string) => Promise.resolve());
    const second = await sendKeptText(ID, { validate, send });

    expect(second).toEqual({ outcome: "saved" });
    expect(send.mock.calls).toEqual([["Hi"]]);
    expect(unsavedText(ID)).toBeNull();
  });
});

describe("saveKeptText", () => {
  it("sends a text once when a second field takes over during the save", async () => {
    const { save, resolve } = pendingSave();
    keepText(ID, "Mine");

    const first = saveKeptText(ID, { ...rules, save });
    const second = await saveKeptText(ID, { ...rules, save });
    resolve();

    expect(second).toEqual({ outcome: "unchanged" });
    expect(await first).toEqual({ outcome: "saved" });
    expect(save).toHaveBeenCalledOnce();
  });

  it("forgets the text for every field once it is saved", async () => {
    keepText(ID, "Mine");
    const seen: (string | null)[] = [];
    const unsubscribe = subscribeToTexts(() => seen.push(unsavedText(ID)));

    await saveKeptText(ID, { ...rules, save: () => Promise.resolve() });
    unsubscribe();

    expect(seen.at(-1)).toBeNull();
  });

  it("keeps what is typed while an earlier text is being saved", async () => {
    const { save, resolve } = pendingSave();
    keepText(ID, "Mine");
    const saving = saveKeptText(ID, { ...rules, save });

    keepText(ID, "Mine too");
    resolve();
    await saving;

    expect(keptText(ID)).toMatchObject({ text: "Mine too" });
  });

  it("keeps the text with the reason when saving fails", async () => {
    const { save, reject } = pendingSave();
    keepText(ID, "Mine");
    const saving = saveKeptText(ID, { ...rules, save });

    reject(new ApiError("forbidden", 403, "Ask the owner"));

    expect(await saving).toEqual({ outcome: "failed", problem: "Ask the owner" });
    expect(keptText(ID)).toMatchObject({ text: "Mine", problem: "Ask the owner" });
  });

  it("can send a text again after a failure", async () => {
    keepText(ID, "Mine");
    await saveKeptText(ID, { ...rules, save: () => Promise.reject(new Error("Offline")) });

    const save = vi.fn(() => Promise.resolve());

    expect(await saveKeptText(ID, { ...rules, save })).toEqual({ outcome: "saved" });
    expect(save).toHaveBeenCalledWith("Mine");
  });

  it("sends nothing when the text matches what is saved", async () => {
    const save = vi.fn(() => Promise.resolve());
    keepText(ID, "Login ");

    expect(await saveKeptText(ID, { ...rules, save })).toEqual({ outcome: "unchanged" });
    expect(save).not.toHaveBeenCalled();
    expect(unsavedText(ID)).toBeNull();
  });

  it("sends nothing when the text is not allowed", async () => {
    const save = vi.fn(() => Promise.resolve());
    keepText(ID, "");

    const result = await saveKeptText(ID, { ...rules, validate: () => "Too short.", save });

    expect(result).toEqual({ outcome: "failed", problem: "Too short." });
    expect(save).not.toHaveBeenCalled();
    expect(unsavedText(ID)).toBe("");
  });

  it("does not bring a text back when the account changed during the save", async () => {
    const { save, reject } = pendingSave();
    keepText(ID, "Mine");
    const saving = saveKeptText(ID, { ...rules, save });

    forgetUnsavedTexts();
    reject(new Error("Signed out"));
    await saving;

    expect(unsavedText(ID)).toBeNull();
  });
});

describe("saveKeptText during another save", () => {
  it("sends a text that goes back to what was saved before", async () => {
    const { save, resolve } = pendingSave();
    keepText(ID, "Sign in");
    const first = saveKeptText(ID, { ...rules, save });

    keepText(ID, "Login");
    const second = saveKeptText(ID, { ...rules, save });
    resolve();
    await Promise.all([first, second]);

    expect(save.mock.calls).toEqual([["Sign in"], ["Login"]]);
    expect(unsavedText(ID)).toBeNull();
  });
});

describe("texts across a reload", () => {
  const reload = async () => {
    vi.resetModules();
    return import("./unsaved-text");
  };

  beforeEach(() => {
    const items = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => void items.set(key, value),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("are still there for the same person, also after signing in again", async () => {
    const before = await reload();
    before.keepTextsOnlyFor("raka");
    before.keepText(ID, "Half a title");

    const after = await reload();
    after.keepTextsOnlyFor("raka");

    expect(after.unsavedText(ID)).toBe("Half a title");
  });

  it("still know which saved value they started from", async () => {
    const before = await reload();
    before.keepText(ID, "Mine", "Login");

    const after = await reload();
    after.keepText(ID, "Mine too", "Theirs");

    expect(after.keptText(ID)?.base).toBe("Login");
  });

  it("are gone for someone else", async () => {
    const before = await reload();
    before.keepTextsOnlyFor("raka");
    before.keepText(ID, "Half a title");

    const after = await reload();
    after.keepTextsOnlyFor("nadya");

    expect(after.unsavedText(ID)).toBeNull();
    expect((await reload()).unsavedText(ID)).toBeNull();
  });

  it("can be sent again when the page was left during a save", async () => {
    const before = await reload();
    before.keepText(ID, "Hi");
    void before.saveKeptText(ID, { ...rules, save: () => new Promise(() => undefined) });

    const after = await reload();

    expect(after.keptText(ID)).toEqual({ text: "Hi" });
  });

  it("start empty when what was stored can't be read", async () => {
    sessionStorage.setItem("jejak.unsavedTexts", "{broken");

    expect((await reload()).unsavedText(ID)).toBeNull();
  });
});

describe("textNotOnItsWay", () => {
  it("leaves out a text while it is being sent, and offers it again after a failure", () => {
    keepText(ID, "Add this");

    startSending(ID, "Add this");
    expect(textNotOnItsWay(ID)).toBeNull();

    endSending(ID, "Add this");
    expect(textNotOnItsWay(ID)).toBe("Add this");
  });

  it("gives what was typed after the text on its way", () => {
    keepText(ID, "First");
    startSending(ID, "First");

    keepText(ID, "Second");

    expect(textNotOnItsWay(ID)).toBe("Second");
  });
});

describe("dropText", () => {
  it("leaves a text that has changed since", () => {
    keepText(ID, "Newer");

    dropText(ID, "Older");

    expect(unsavedText(ID)).toBe("Newer");
  });
});
