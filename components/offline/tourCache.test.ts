import { presetById } from "@unseen/engine";
import { describe, expect, it } from "vitest";
import { fakeCache } from "./fakes";
import {
  listTours,
  loadTour,
  removeTour,
  saveTour,
  stepAudio,
  tourKey,
  toursOf,
  type TourAbout,
} from "./tourCache";

const ok = (size: number) => async () => ({
  ok: true,
  blob: async () => new Blob([new Uint8Array(size)], { type: "audio/mpeg" }),
});
const steps = [
  { text: "This is a cubic curve.", audioUrl: "https://s3/a.mp3" },
  {
    text: "Its highest turning point.",
    at: [-1, 2] as [number, number],
    audioUrl: "https://s3/b.mp3",
  },
  { text: "Browser voice step.", audioUrl: null },
];
const about = (voice = "Ruth", id = "preset-cubic"): TourAbout => ({
  title: "Cubic",
  href: `/explore?preset=${id}`,
  doc: presetById("preset-cubic")!.doc,
  source: { kind: "preset", id },
  voice,
});

describe("tours saved for offline (F26)", () => {
  it("gives the same tour the same key and another voice another key", () => {
    const source = { kind: "preset", id: "p" };
    expect(tourKey(source, "Ruth", "calm", 1)).toBe(
      tourKey(source, "Ruth", "calm", 1),
    );
    expect(tourKey(source, "Ruth", "calm", 1)).not.toBe(
      tourKey(source, "Matthew", "calm", 1),
    );
  });

  it("saves the sound, the steps and the diagram, then plays a step's sound", async () => {
    const cache = fakeCache();
    const saved = await saveTour(cache, "t1", about(), steps, ok(1000));
    expect(saved.bytes).toBe(2000);
    expect(saved.steps.map((s) => s.audioKey)).toEqual([
      "/offline-audio/t1/0",
      "/offline-audio/t1/1",
      null,
    ]);
    const loaded = await loadTour(cache, "t1");
    expect(loaded).toEqual(saved);
    expect(loaded?.doc?.id).toBe("preset-cubic");
    expect((await stepAudio(cache, "/offline-audio/t1/0"))?.size).toBe(1000);
  });

  it("lists the newest first and finds one diagram's tours in any voice", async () => {
    const cache = fakeCache();
    const at = (day: number) => new Date(Date.UTC(2026, 11, day));
    await saveTour(cache, "t1", about("Ruth"), steps, ok(10), at(20));
    await saveTour(cache, "t2", about("Matthew"), steps, ok(10), at(21));
    await saveTour(cache, "t3", about("Ruth", "other"), steps, ok(10), at(22));
    expect((await listTours(cache)).map((t) => t.key)).toEqual([
      "t3",
      "t2",
      "t1",
    ]);
    const { source } = about();
    expect((await toursOf(cache, source, null)).map((t) => t.voice)).toEqual([
      "Matthew",
      "Ruth",
    ]);
  });

  it("treats a tour with missing sound as not saved, and removes a tour completely", async () => {
    const cache = fakeCache();
    await saveTour(cache, "t1", about(), steps, ok(10));
    await saveTour(cache, "t2", about(), steps, ok(10));
    cache.store.delete("/offline-audio/t1/0");
    expect(await loadTour(cache, "t1")).toBeNull();
    await removeTour(cache, "t2");
    expect([...cache.store.keys()].some((k) => k.includes("t2"))).toBe(false);
  });

  it("changes nothing when a download fails or the tour is too large", async () => {
    const cache = fakeCache();
    const before = await saveTour(cache, "t", about(), steps, ok(10));
    const lost = async (url: string) => ({
      ok: !url.endsWith("b.mp3"),
      blob: async () => new Blob(["new"]),
    });
    await expect(saveTour(cache, "t", about(), steps, lost)).rejects.toThrow(
      "Step 2 could not be downloaded.",
    );
    await expect(
      saveTour(cache, "t", about(), steps, ok(15_000_000)),
    ).rejects.toThrow("too large");
    expect(await loadTour(cache, "t")).toEqual(before);
    expect((await stepAudio(cache, "/offline-audio/t/0"))?.size).toBe(10);
  });

  it("leaves nothing behind when the device has no room left, and says so", async () => {
    const cache = fakeCache();
    const put = cache.put;
    cache.put = async (url, res) => {
      if (String(url).endsWith("/1"))
        throw new DOMException("full", "QuotaExceededError");
      return put(url, res);
    };
    await expect(saveTour(cache, "t", about(), steps, ok(10))).rejects.toThrow(
      "no room left",
    );
    expect(cache.store.size).toBe(0);
  });
});
