import { describe, expect, it } from "vitest";
import { levelToursSummary, saveLevelTours, type LevelTopic } from "./levelTours";

const topics: LevelTopic[] = ["a", "b", "c", "d"].map((id) => ({ id, title: `Topic ${id}` }));

describe("saving every tour of a level (Unseen 2.0)", () => {
  it("skips what is there, keeps the page of each and counts what really happened", async () => {
    const progress: number[] = [];
    const results = await saveLevelTours(topics, {
      has: async (t) => t.id === "a",
      save: async (t) => {
        if (t.id === "c") throw new Error("Step 2 could not be downloaded.");
        return t.id === "d" ? null : { bytes: 400_000 };
      },
      keepPage: async () => true,
      onProgress: (done) => progress.push(done),
    });
    expect(results.map((r) => r.outcome)).toEqual(["had", "saved", "failed", "browser"]);
    expect(progress).toEqual([1, 2, 3, 4]);
    const words = levelToursSummary(results, 4);
    expect(words).toContain("Saved 1 tour, 400 kilobytes.");
    expect(words).toContain("1 tour was saved already.");
    expect(words).toContain("could not be saved: Topic c");
    expect(words).toContain("read by the browser voice");
  });

  it("stops at a full device and when asked, keeping what came before", async () => {
    let calls = 0;
    const full = await saveLevelTours(topics, {
      has: async () => false,
      save: async () => {
        calls++;
        if (calls === 2) throw new Error("There is no room left on this device.");
        return { bytes: 1_500_000 };
      },
      keepPage: async () => false,
    });
    expect(full.map((r) => r.outcome)).toEqual(["saved", "full"]);
    expect(levelToursSummary(full, 4)).toMatch(/no room left.*1 lesson page could not be kept/);

    let n = 0;
    const stopped = await saveLevelTours(topics, { has: async () => false, save: async () => ({ bytes: 1 }), keepPage: async () => true, stopped: () => n++ >= 2 });
    expect(stopped).toHaveLength(2);
    expect(levelToursSummary(stopped, 4)).toContain("Stopped after 2 of 4.");
  });
});
