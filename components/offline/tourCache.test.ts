import { describe, expect, it } from "vitest";
import { listTours, loadTour, removeTour, saveTour, spokenSize, stepAudio, tourKey } from "./tourCache";

/** A Cache Storage stand in: string keys, Response values. */
function fakeCache() {
  const store = new Map<string, Response>();
  const k = (r: RequestInfo | URL) => new URL(typeof r === "string" ? r : r instanceof URL ? r.href : r.url, "http://localhost").pathname;
  return {
    store,
    async match(r: RequestInfo | URL) {
      const hit = store.get(k(r));
      return hit ? hit.clone() : undefined;
    },
    async put(r: RequestInfo | URL, res: Response) {
      store.set(k(r), res);
    },
    async delete(r: RequestInfo | URL) {
      return store.delete(k(r));
    },
    async keys() {
      return [...store.keys()].map((u) => ({ url: `http://localhost${u}` }) as Request);
    },
  };
}

const ok = (size: number) => async () => ({ ok: true, blob: async () => new Blob([new Uint8Array(size)], { type: "audio/mpeg" }) });
const steps = [
  { text: "This is a parabola.", audioUrl: "https://s3/a.mp3" },
  { text: "The vertex.", at: [2, -1] as [number, number], audioUrl: "https://s3/b.mp3" },
  { text: "Browser voice step.", audioUrl: null },
];

describe("tours saved for offline (F26)", () => {
  it("gives the same tour the same key and another voice another key", () => {
    expect(tourKey({ kind: "preset", id: "p" }, "Ruth", "calm", 1)).toBe(tourKey({ kind: "preset", id: "p" }, "Ruth", "calm", 1));
    expect(tourKey({ kind: "preset", id: "p" }, "Ruth", "calm", 1)).not.toBe(tourKey({ kind: "preset", id: "p" }, "Matthew", "calm", 1));
  });

  it("saves the audio and steps, loads them back and plays a step's audio", async () => {
    const cache = fakeCache();
    const saved = await saveTour(cache, "t1", "Parabola", steps, ok(1000), new Date("2026-12-15T10:00:00Z"));
    expect(saved.bytes).toBe(2000);
    expect(saved.steps.map((s) => s.audioKey)).toEqual(["/offline-audio/t1/0", "/offline-audio/t1/1", null]);
    const loaded = await loadTour(cache, "t1");
    expect(loaded?.steps[1]).toEqual({ text: "The vertex.", at: [2, -1], audioKey: "/offline-audio/t1/1" });
    expect((await stepAudio(cache, "/offline-audio/t1/0"))?.size).toBe(1000);
    expect((await listTours(cache)).map((t) => t.title)).toEqual(["Parabola"]);
  });

  it("treats a tour with missing audio as not saved, and removes a tour completely", async () => {
    const cache = fakeCache();
    await saveTour(cache, "t1", "A", steps, ok(10));
    await saveTour(cache, "t2", "B", steps, ok(10));
    cache.store.delete("/offline-audio/t1/0");
    expect(await loadTour(cache, "t1")).toBeNull();
    await removeTour(cache, "t2");
    expect([...cache.store.keys()].some((k) => k.includes("t2"))).toBe(false);
  });

  it("stops on a failed download or a tour that is too large", async () => {
    await expect(saveTour(fakeCache(), "t", "x", steps, async () => ({ ok: false, blob: async () => new Blob() }))).rejects.toThrow("Step 1 could not be downloaded.");
    await expect(saveTour(fakeCache(), "t", "x", steps, ok(15_000_000))).rejects.toThrow("too large");
  });

  it("says sizes in words", () => {
    expect(spokenSize(1_234_567)).toBe("1.2 megabytes");
    expect(spokenSize(340_200)).toBe("340 kilobytes");
  });
});
