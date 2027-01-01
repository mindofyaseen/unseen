import { describe, expect, it } from "vitest";
import { FAST_STORAGE_KEY, loadFast, saveFast, splitAnswer } from "./fastListener";

describe("fast listener setting", () => {
  it("is off by default and round trips through its own key", () => {
    expect(FAST_STORAGE_KEY).toBe("unseen.v2.cloud.fast");
    expect(loadFast(null)).toBe(false);
    expect(loadFast("yes")).toBe(false);
    expect(loadFast(saveFast(true))).toBe(true);
    expect(loadFast(saveFast(false))).toBe(false);
  });

  it("says the core first and keeps the rest for Say more", () => {
    expect(splitAnswer("The shelf holds files.", "Shelf keeps files", true)).toEqual({ first: "Shelf keeps files", more: "The shelf holds files." });
  });

  it("says the whole answer when the mode is off or there is no core", () => {
    expect(splitAnswer("The shelf holds files.", "Shelf keeps files", false)).toEqual({ first: "The shelf holds files.", more: "" });
    expect(splitAnswer("I am not sure.", undefined, true)).toEqual({ first: "I am not sure.", more: "" });
  });
});
