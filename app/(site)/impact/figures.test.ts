import { describe, expect, it } from "vitest";
import { finding } from "@/components/impact/chart";
import { charts, totals, type Stats } from "./figures";

const stats: Stats = {
  since: "2026-12-07",
  challenge: { runs: 1284 },
  diagrams: {
    photoConverted: 37,
    photoHigh: 21,
    photoMedium: 12,
    photoLow: 4,
    published: 9,
    bySubject: [
      { subject: "Math", count: 6 },
      { subject: "Physics", count: 3 },
    ],
  },
  teaching: { submissions: 58, liveClasses: 2 },
  audio: { tourPlays: 212 },
  touchCopies: { pdf: 18, svg: 3, stl: 7 },
  activity: [
    { day: "2026-12-20", count: 2 },
    { day: "2026-12-21", count: 0 },
    { day: "2026-12-22", count: 9 },
  ],
};

describe("what the Impact page counts", () => {
  it("says which time each total covers: since the first day, or now", () => {
    expect(totals(stats).map((t) => [t.label, t.value, t.period])).toEqual([
      ["Photos converted", 37, "Since Dec 7, 2026"],
      ["Diagrams published", 9, "In the Library now"],
      ["Homework handed in", 58, "Since Dec 7, 2026"],
      ["Live classes", 2, "Since Dec 7, 2026"],
      ["Listening game rounds", 1284, "Since Dec 7, 2026"],
      ["Narrations requested", 212, "Since Dec 7, 2026"],
    ]);
  });

  it("says which time each chart covers", () => {
    expect(charts(stats).map((c) => [c.id, c.period])).toEqual([
      ["days", "Dec 20 to Dec 22, days in UTC"],
      ["subjects", "In the Library now"],
      ["photos", "Since Dec 7, 2026"],
      ["copies", "Since Dec 7, 2026"],
    ]);
  });

  it("names no day before the first event", () => {
    const none = { ...stats, since: null };
    expect(totals(none).map((t) => t.period)).toEqual([
      "So far",
      "In the Library now",
      "So far",
      "So far",
      "So far",
      "So far",
    ]);
    expect(charts(none).map((c) => c.period)).toEqual([
      "Dec 20 to Dec 22, days in UTC",
      "In the Library now",
      "So far",
      "So far",
    ]);
  });

  it("says what an event is, and compares no part of the days with another", () => {
    const [days] = charts(stats);
    expect(days!.note).toBe(
      "An event is a round of the Listening game, a homework answer handed in, a photo converted or a student joining a live class.",
    );
    expect(finding(days!.series)).toBe(
      "11 events in 3 days. Dec 22 has the most: 9.",
    );
  });

  it("keeps the values in the order of the table", () => {
    expect(charts(stats).map((c) => c.series.points)).toEqual([
      [
        { label: "Dec 20", value: 2 },
        { label: "Dec 21", value: 0 },
        { label: "Dec 22", value: 9 },
      ],
      [
        { label: "Math", value: 6 },
        { label: "Physics", value: 3 },
      ],
      [
        { label: "High", value: 21 },
        { label: "Medium", value: 12 },
        { label: "Low", value: 4 },
      ],
      [
        { label: "PDF", value: 18 },
        { label: "SVG", value: 3 },
        { label: "3D print (STL)", value: 7 },
      ],
    ]);
  });
});
