import { readFileSync } from "node:fs";
import { presetById } from "@unseen/engine";
import { describe, expect, it } from "vitest";
import { PAGES } from "@/components/page/pages";
import { OFFLINE_CACHE, type Device } from "./device";
import {
  BUILT_IN,
  groupOf,
  inventory,
  ONLINE_ONLY,
  wantedPage,
  type Item,
} from "./inventory";
import type { SavedTour } from "./tourCache";

const levels = [
  { id: "grade-9", title: "Grade 9", topics: ["a", "b"] },
  { id: "grade-11", title: "Grade 11", topics: ["c", "d", "e"] },
  { id: "university", title: "University", topics: ["f"] },
].map((l) => ({
  ...l,
  topics: l.topics.map((id) => ({ id, title: `Lesson ${id}` })),
}));
const noon = new Date(2026, 11, 22, 12, 0).toISOString();
const tour = (key: string, over: Partial<SavedTour> = {}): SavedTour => ({
  key,
  title: "y = x^2 - 4",
  href: "/explore?diagram=a",
  doc: presetById("preset-cubic")!.doc,
  voice: "Ruth",
  savedAt: noon,
  bytes: 1_200_000,
  steps: [{ text: "One.", audioKey: null }],
  ...over,
});
const device = (lessons: string[], tours: SavedTour[] = []): Device => ({
  pages: new Map(
    [
      "/offline",
      ...BUILT_IN.map((p) => p.href),
      ...lessons.map((id) => `/learn/${id}`),
    ].map((path) => [path, { bytes: 88_000, savedAt: noon }]),
  ),
  tours,
});
const byId = (items: Item[]) => new Map(items.map((i) => [i.id, i]));
const brief = ({ status, action, detail }: Item) => [status, action, detail];

describe("the list and the worker (public/sw.js)", () => {
  const worker = readFileSync("public/sw.js", "utf8");

  it("name the same pages and the same cache", () => {
    const pages = /const PAGES = (\[[^\]]+\])/.exec(worker)![1]!;
    const names = [...pages.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    expect(names.sort()).toEqual(
      [...BUILT_IN.map((p) => p.href), "/offline"].sort(),
    );
    expect(worker).toContain(`const CACHE = "${OFFLINE_CACHE}"`);
  });

  it("never lists a page twice", () => {
    const all = [...BUILT_IN, ...ONLINE_ONLY].map((p) => p.href);
    expect(new Set(all).size).toBe(all.length);
  });
});

describe("what this device can use offline", () => {
  it("says what is ready, partly saved and not saved, with one action each", () => {
    const items = byId(inventory(levels, device(["a", "b", "c"]), "ready"));
    expect(brief(items.get("grade-9")!)).toEqual([
      "Ready",
      "Open",
      "2 lessons, 176 kilobytes, saved 22 December 2026.",
    ]);
    expect(items.get("grade-9")!.href).toBe("/learn?level=grade-9");
    expect(brief(items.get("grade-11")!)).toEqual([
      "Partly saved",
      "Retry",
      "1 of 3 lessons saved. The rest is about 180 kilobytes.",
    ]);
    expect(brief(items.get("university")!)).toEqual([
      "Not saved",
      "Save for offline",
      "1 lesson, about 90 kilobytes.",
    ]);
    expect(items.get("/explore")!.status).toBe("Ready");
    expect(items.get("/photo")!.status).toBe("Online only");
    // Only what the learner saved can be removed.
    expect(
      [...items.values()].filter((i) => i.removal).map((i) => i.id),
    ).toEqual(["grade-9", "grade-11"]);
  });

  it("keeps two tours with one title apart", () => {
    const items = inventory(
      levels,
      device([], [tour("t1"), tour("t2", { voice: "Matthew" })]),
      "ready",
    ).filter((i) => i.tour);
    expect(items.map((i) => i.id)).toEqual(["t1", "t2"]);
    expect(items.map((i) => i.href)).toEqual([
      "/explore?diagram=a&tour=t1",
      "/explore?diagram=a&tour=t2",
    ]);
    expect(items[0]!.detail).toBe(
      "Narrated by Ruth. 1 step, 1.2 megabytes, saved 22 December 2026 at 12:00.",
    );
    expect(items[1]!.removal!.means).toContain("Narrated by Matthew.");
    expect(items[1]!.removal!.name).toBe("the y = x² − 4 tour");
  });

  it("calls a tour ready only when its page and its diagram are here", () => {
    const { pages } = device(["a"]);
    const items = byId(
      inventory(
        levels,
        {
          pages,
          tours: [
            tour("here"),
            tour("lesson", { href: "/learn/a", doc: undefined }),
            tour("no-page", { href: "/learn/z" }),
            tour("no-diagram", { doc: undefined }),
          ],
        },
        "ready",
      ),
    );
    expect(items.get("here")!.status).toBe("Ready");
    expect(items.get("lesson")!.status).toBe("Ready");
    expect(brief(items.get("no-page")!).slice(0, 2)).toEqual([
      "Partly saved",
      "Retry",
    ]);
    expect(brief(items.get("no-diagram")!).slice(0, 2)).toEqual([
      "Partly saved",
      null,
    ]);
    // A lesson that is here for its tour does not make its level partly saved.
    expect(items.get("grade-9")!.status).toBe("Not saved");
  });

  it("promises nothing before the worker is in charge, and nothing at all without one", () => {
    const here = device(["a", "b"], [tour("t1")]);
    const preparing = inventory(levels, here, "preparing");
    expect(preparing.some((i) => groupOf(i.status) === "ready")).toBe(false);
    expect(byId(preparing).get("/explore")!.action).toBeNull();
    const cannot = inventory(levels, here, "cannot");
    expect(new Set(cannot.map((i) => i.status))).toEqual(
      new Set(["Online only"]),
    );
  });
});

describe("the page that was asked for", () => {
  const from = (search: string) =>
    wantedPage({ origin: "https://unseen.test", search }, levels);

  it("is named when the site knows it", () => {
    expect(from("?wanted=%2Fphoto")).toEqual({
      href: "https://unseen.test/photo",
      title: PAGES.photo.title,
    });
    expect(from("?wanted=%2Flearn%2Fc%3Ftask%3D2")).toEqual({
      href: "https://unseen.test/learn/c?task=2",
      title: "Lesson c",
    });
    expect(from("?wanted=%2Flearn%2Fclass%2Ftest%2F1")!.title).toBeUndefined();
  });

  it("is never on another site", () => {
    expect(from("")).toBeNull();
    for (const bad of [
      "https://evil.test/",
      "//evil.test",
      "/\\evil.test",
      "javascript:alert(1)",
    ])
      expect(from(`?wanted=${encodeURIComponent(bad)}`)).toBeNull();
    expect(from("?wanted=%2F.%2F%2Fevil.test")!.href).toMatch(
      /^https:\/\/unseen\.test\//,
    );
  });
});
