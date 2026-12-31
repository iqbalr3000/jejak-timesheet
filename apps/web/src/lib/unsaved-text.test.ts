import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "./api";
import {
  dropText,
  forgetUnsavedTexts,
  keepText,
  keptText,
  saveKeptText,
  sendKeptText,
  subscribeToTexts,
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

describe("dropText", () => {
  it("leaves a text that has changed since", () => {
    keepText(ID, "Newer");

    dropText(ID, "Older");

    expect(unsavedText(ID)).toBe("Newer");
  });
});
