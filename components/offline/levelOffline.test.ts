import { describe, expect, it } from "vitest";
import { countSaved, estimateBytes, levelPaths, spokenBytes } from "./levelOffline";

describe("saving a level for offline (ADR-064)", () => {
  it("lists the Learn index and each lesson", () => {
    expect(levelPaths(["g9-a", "g9-b"])).toEqual(["/learn", "/learn/g9-a", "/learn/g9-b"]);
  });

  it("estimates the shared scripts only once", () => {
    expect(estimateBytes(10, false)).toBe(700_000);
    expect(estimateBytes(10, true)).toBe(550_000);
    expect(spokenBytes(estimateBytes(29, false))).toBe("1.7 megabytes");
    expect(spokenBytes(estimateBytes(5, false))).toBe("425 kilobytes");
  });

  it("counts what is already saved", async () => {
    const have = new Set(["/learn", "/learn/g9-a"]);
    const cache = { match: async (p: RequestInfo | URL) => (have.has(String(p)) ? new Response("") : undefined) };
    expect(await countSaved(cache, levelPaths(["g9-a", "g9-b"]))).toBe(2);
  });
});
