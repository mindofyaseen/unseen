import { describe, expect, it } from "vitest";
import type { Device } from "./device";
import { estimateBytes, levelCopy, levelEnding } from "./levelOffline";
import type { SavedTour } from "./tourCache";
import { spokenSize } from "./words";

const level = {
  title: "University",
  topics: ["a", "b", "c", "d", "e"].map((id) => ({
    id,
    title: `Lesson ${id}`,
  })),
};
const device = (lessons: string[], tours: string[] = []): Device => ({
  pages: new Map(
    ["/learn", ...lessons.map((id) => `/learn/${id}`)].map((path, i) => [
      path,
      { bytes: 100_000, savedAt: `2026-12-2${i}T10:00:00Z` },
    ]),
  ),
  tours: tours.map((id) => ({ href: `/learn/${id}` }) as SavedTour),
});

describe("a level saved for offline (ADR-064)", () => {
  it("is measured from the stored copies, and is as old as its oldest lesson", () => {
    const copy = levelCopy(level, device(["a", "b", "c", "d", "e"]));
    expect(copy).toMatchObject({
      lessons: 5,
      saved: 5,
      bytes: 500_000,
      savedAt: "2026-12-21T10:00:00Z",
      missing: [],
    });
    expect(copy.own).toHaveLength(5);
  });

  it("knows no day when one copy has none", () => {
    const some = device(["a", "b"]);
    const pages = new Map(some.pages).set("/learn/b", {
      bytes: 1,
      savedAt: null,
    });
    expect(levelCopy(level, { ...some, pages }).savedAt).toBeNull();
  });

  it("does not count a lesson that is only here for a saved tour as its own", () => {
    const copy = levelCopy(level, device(["a", "b"], ["b"]));
    expect(copy.saved).toBe(2);
    expect(copy.own).toEqual(["/learn/a"]);
    expect(copy.missing).toEqual(["/learn/c", "/learn/d", "/learn/e"]);
  });

  it("estimates only what is left to fetch", () => {
    expect(spokenSize(estimateBytes(levelCopy(level, device([]))))).toBe(
      "450 kilobytes",
    );
    expect(
      spokenSize(estimateBytes(levelCopy(level, device(["a", "b"])))),
    ).toBe("270 kilobytes");
  });

  it("says what was really saved, names two or three lessons and counts more", () => {
    const end = (lessons: string[], full = false) =>
      levelEnding(level, levelCopy(level, device(lessons)), full);
    expect(end(["a", "b", "c", "d", "e"])).toEqual({
      kind: "done",
      label: "Saved",
      detail: "5 lessons, 500 kilobytes. They open with no connection.",
    });
    expect(end(["a", "b", "c"])).toEqual({
      kind: "error",
      message:
        "3 of 5 lessons saved. Not saved yet: Lesson d and Lesson e. Check the connection, then try again.",
    });
    expect(end(["a"])).toEqual({
      kind: "error",
      message: "1 of 5 lessons saved. Check the connection, then try again.",
    });
    expect(end(["a"], true)).toMatchObject({
      message: expect.stringContaining("no room left"),
    });
  });
});
