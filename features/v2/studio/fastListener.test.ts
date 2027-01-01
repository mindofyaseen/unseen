import { describe, expect, it } from "vitest";
import { FAST_STORAGE_KEY, loadFast, saveFast } from "./fastListener";

describe("fast listener setting", () => {
  it("is off by default and round trips through its own key", () => {
    expect(FAST_STORAGE_KEY).toBe("unseen.v2.cloud.fast");
    expect(loadFast(null)).toBe(false);
    expect(loadFast("yes")).toBe(false);
    expect(loadFast(saveFast(true))).toBe(true);
    expect(loadFast(saveFast(false))).toBe(false);
  });
});
