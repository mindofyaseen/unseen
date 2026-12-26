import { describe, expect, it } from "vitest";
import { KEY_BINDINGS } from "@unseen/engine";
import { SURFACE_KEYS, keysOnPage, roundKeys, spokenKeys } from "./keys";

const page = { path: "/privacy", diagram: false, task: false, letters: true };
const titles = (p: Partial<typeof page>) =>
  keysOnPage({ ...page, ...p }).map((g) => g.title);
const all = (p: Partial<typeof page>) =>
  keysOnPage({ ...page, ...p }).flatMap((g) => g.lines.map((l) => l.keys));

describe("keyboard help", () => {
  it("lists only what works on the page", () => {
    expect(titles({})).toEqual(["On every page"]);
    expect(titles({ path: "/explore", diagram: true })).toEqual([
      "On every page",
      "While exploring a diagram",
    ]);
    expect(titles({ path: "/surface" })).toContain(
      "While exploring the surface",
    );
    expect(titles({ path: "/learn/class/test/t1" })).toContain("In a test");
  });

  it("leaves out single letters that are turned off", () => {
    expect(all({ letters: false })).not.toContain("V");
    expect(
      titles({ path: "/learn/class/test/t1", letters: false }),
    ).not.toContain("In a test");
  });

  it("shows the answering keys only in a task, and every other engine key", () => {
    const explore = all({ diagram: true });
    const task = all({ diagram: true, task: true });
    expect(explore).not.toContain("M");
    expect(task).toContain("M");
    for (const b of KEY_BINDINGS)
      if (!/homework|lock a guess/.test(b.action))
        expect(explore).toContain(b.keys);
  });

  it("offers no key in a round that would give the answer away", () => {
    const round = roundKeys(true, 1).map((l) => l.keys);
    expect(round).toContain("Space or Enter");
    expect(round).not.toContain("L / Shift+L");
    expect(round).not.toContain("D");
    expect(round).not.toContain("Up / Down arrow");
    expect(roundKeys(false, 2).map((l) => l.keys)).toContain("Up / Down arrow");
    expect(roundKeys(false).map((l) => l.keys)).not.toContain("R");
  });

  it("reads as a sentence", () => {
    expect(spokenKeys(SURFACE_KEYS)).toMatch(
      /^Left \/ Right arrow: change x\. .*Escape: stop\.$/,
    );
  });
});
