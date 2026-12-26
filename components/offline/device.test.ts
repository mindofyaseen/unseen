import { presetById } from "@unseen/engine";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgetTour, keepPage, OFFLINE_CACHE, readDevice } from "./device";
import { fakeCaches } from "./fakes";
import { AUDIO_CACHE, saveTour } from "./tourCache";

const caches = { now: fakeCaches() };
const page = async (path: string, headers: Record<string, string> = {}) =>
  (await caches.now.open(OFFLINE_CACHE)).put(
    path,
    new Response("12345", { headers }),
  );
const lessonTour = async (key: string, id: string) =>
  saveTour(
    await caches.now.open(AUDIO_CACHE),
    key,
    {
      title: "A lesson",
      href: `/learn/${id}`,
      doc: presetById("preset-cubic")!.doc,
      source: { kind: "topic", id },
      voice: "Ruth",
    },
    [],
    vi.fn(),
  );
const kept = async () => [...(await readDevice()).pages.keys()].sort();

beforeEach(() => {
  caches.now = fakeCaches();
  vi.stubGlobal("caches", caches.now);
});
afterEach(() => vi.unstubAllGlobals());

describe("what this device holds", () => {
  it("reads pages with their size and day, and leaves the build's files out", async () => {
    await page("/explore", {
      "x-unseen-bytes": "900",
      "x-unseen-saved": "2026-12-22T10:00:00Z",
    });
    await page("/learn/old");
    await page("/_next/static/chunks/a.js");
    const { pages } = await readDevice();
    expect(Object.fromEntries(pages)).toEqual({
      "/explore": { bytes: 900, savedAt: "2026-12-22T10:00:00Z" },
      "/learn/old": { bytes: 5, savedAt: null },
    });
  });

  it("holds nothing in a browser that keeps nothing", async () => {
    vi.unstubAllGlobals();
    expect(await readDevice()).toEqual({ pages: new Map(), tours: [] });
  });

  it("does not call a page kept when no worker can open it", async () => {
    await page("/explore");
    expect(await keepPage("/explore")).toBe(false);
  });
});

describe("removing a saved tour", () => {
  it("takes the lesson that was kept for it alone", async () => {
    await page("/learn");
    await page("/learn/a");
    await lessonTour("t1", "a");
    await forgetTour("t1");
    expect(await kept()).toEqual(["/learn"]);
    expect((await readDevice()).tours).toEqual([]);
  });

  it("leaves the lesson for another tour of it, and for a saved level", async () => {
    await page("/learn/a");
    await lessonTour("t1", "a");
    await lessonTour("t2", "a");
    await forgetTour("t1");
    expect(await kept()).toEqual(["/learn/a"]);
    await page("/learn/b");
    await forgetTour("t2");
    expect(await kept()).toEqual(["/learn/a", "/learn/b"]);
  });

  it("never takes a page of the site", async () => {
    await page("/explore");
    const cache = await caches.now.open(AUDIO_CACHE);
    const about = {
      title: "Cubic",
      href: "/explore?preset=preset-cubic",
      doc: presetById("preset-cubic")!.doc,
      source: { kind: "preset" as const, id: "preset-cubic" },
      voice: "Ruth",
    };
    await saveTour(cache, "t1", about, [], vi.fn());
    await forgetTour("t1");
    expect(await kept()).toEqual(["/explore"]);
  });
});
