import { describe, expect, it } from "vitest";
import {
  chartTones,
  finding,
  heard,
  introduction,
  top,
  type Point,
  type Series,
} from "./chart";

const points = (values: Record<string, number | null>): Point[] =>
  Object.entries(values).map(([label, value]) => ({ label, value }));

const days = (values: Record<string, number | null>): Series => ({
  kind: "days",
  name: "Events each day",
  unit: ["event", "events"],
  group: ["day", "days"],
  none: "No events in these days.",
  points: points(values),
});
const subjects = (values: Record<string, number | null>): Series => ({
  kind: "categories",
  name: "Diagrams by subject",
  unit: ["diagram", "diagrams"],
  group: ["subject", "subjects"],
  none: "No diagram is published yet.",
  points: points(values),
});

describe("the notes of a chart", () => {
  it("keeps a missing value as a gap and zero as the lowest note", () => {
    const t = chartTones(points({ a: 0, b: null, c: 10 }));
    expect(t[0]!.hz).toBeCloseTo(220);
    expect(t[1]).toBeNull();
    expect(t[2]!.hz).toBeCloseTo(880);
    expect(t[0]!.pan).toBeLessThan(t[2]!.pan);
  });
});

describe("the finding", () => {
  it("names the total and the day with the most", () => {
    expect(finding(days({ "Dec 1": 1, "Dec 2": 0, "Dec 3": 3 }))).toBe(
      "4 events in 3 days. Dec 3 has the most: 3.",
    );
    expect(finding(days({ "Dec 1": 0, "Dec 2": 1 }))).toBe(
      "1 event in 2 days. Dec 2 has the most: 1.",
    );
  });
  it("never compares the older half with the newer one, which keeps more records", () => {
    const rising = finding(days({ "Dec 1": 0, "Dec 2": 1, "Dec 3": 9 }));
    expect(rising).not.toMatch(/busier|quieter|half|more than/);
  });
  it("names every group that shares the first place", () => {
    expect(finding(subjects({ Math: 4, Physics: 4, Biology: 2 }))).toBe(
      "10 diagrams in 3 subjects. Math and Physics have the most: 4 each.",
    );
    expect(
      finding(subjects({ Math: 2, Physics: 2, Biology: 2, Geometry: 1 })),
    ).toBe(
      "7 diagrams in 4 subjects. Math, Physics and Biology have the most: 2 each.",
    );
  });
  it("counts the groups when too many share it to name them", () => {
    expect(finding(days({ a: 1, b: 1, c: 1, d: 1, e: 0 }))).toBe(
      "4 events in 5 days. 4 days have the most: 1 each.",
    );
    expect(finding(subjects({ Math: 2, Physics: 2 }))).toBe(
      "4 diagrams in 2 subjects, the same in each: 2.",
    );
  });
  it("names the only group there is", () => {
    expect(finding(subjects({ Math: 4 }))).toBe(
      "4 diagrams in 1 subject, Math.",
    );
  });
  it("tells a missing value from a zero", () => {
    expect(finding(days({ "Dec 1": 3, "Dec 2": null, "Dec 3": 0 }))).toBe(
      "3 events in 2 days. Dec 1 has the most: 3. 1 day is unavailable.",
    );
    expect(finding(days({ "Dec 1": 0, "Dec 2": 0 }))).toBe(
      "No events in these days.",
    );
    expect(finding(days({ "Dec 1": 0, "Dec 2": null, "Dec 3": null }))).toBe(
      "No events in these days. 2 days are unavailable.",
    );
    expect(finding(days({ "Dec 1": null }))).toBe(
      "These figures are unavailable right now.",
    );
    expect(finding(subjects({}))).toBe("No diagram is published yet.");
  });
});

describe("the line before the first note", () => {
  it("says the series, how many values, their order and what low and high mean", () => {
    expect(introduction(days({ "Dec 1": 0, "Dec 2": 42 }))).toBe(
      "Events each day. 2 days in order. The lowest note is 0, the highest is 42.",
    );
    expect(introduction(subjects({ Math: 1200, Physics: 3 }))).toBe(
      "Diagrams by subject. 2 subjects in table order. The lowest note is 0, the highest is 1,200.",
    );
  });
  it("explains the sound of a missing value only when there is one", () => {
    expect(introduction(days({ "Dec 1": 0, "Dec 2": null, "Dec 3": 2 }))).toBe(
      "Events each day. 3 days in order. The lowest note is 0, the highest is 2. An unavailable day has its own sound.",
    );
  });
  it("has nothing to play without a value above zero", () => {
    expect(top(points({ a: 0, b: null }))).toBe(0);
    expect(top(points({}))).toBe(0);
    expect(top(points({ a: 0, b: 7 }))).toBe(7);
  });
});

describe("the value being heard", () => {
  it("is a number with its unit, or unavailable", () => {
    const s = days({ "Dec 3": 14, "Dec 4": 1, "Dec 5": null, "Dec 6": 0 });
    expect(s.points.map((p) => heard(p, s.unit))).toEqual([
      "Dec 3: 14 events",
      "Dec 4: 1 event",
      "Dec 5: unavailable",
      "Dec 6: 0 events",
    ]);
  });
  it("can leave the unit out for the steady reading", () => {
    expect(heard({ label: "Dec 3", value: 1400 })).toBe("Dec 3: 1,400");
    expect(heard({ label: "Dec 5", value: null })).toBe("Dec 5: unavailable");
  });
});
