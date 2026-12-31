import { describe, expect, it } from "vitest";
import { demoReducer, freshDemo, LIGHTS_OUT_SUMMARY, MATH_STEPS, progressLabel, REAL_LINES, REAL_LINKS, stopAnnouncement, STOPS, STUDIO_HREF, STUDIO_LINES, type DemoAction, type DemoState } from "./steps";

const run = (...actions: Exclude<DemoAction["type"], "goto">[]): DemoState =>
  actions.reduce((s, type) => demoReducer(s, { type } as DemoAction), freshDemo());

const LONG_DASH = new RegExp(`[${String.fromCharCode(0x2013)}${String.fromCharCode(0x2014)}]`);

describe("demo step machine", () => {
  it("has six stops and says where you are", () => {
    expect(STOPS).toHaveLength(6);
    expect(progressLabel(2)).toBe("Step 3 of 6");
    expect(stopAnnouncement(0)).toBe("Step 1 of 6: Lights out.");
  });

  it("moves next and back without leaving the ends", () => {
    expect(run("next", "next")).toEqual({ index: 2, done: false });
    expect(run("next", "back")).toEqual({ index: 0, done: false });
    expect(run("back")).toEqual({ index: 0, done: false });
  });

  it("skips like next and is done after the last stop", () => {
    expect(run("skip")).toEqual({ index: 1, done: false });
    const done = run("skip", "skip", "skip", "skip", "skip", "skip");
    expect(done.done).toBe(true);
    expect(demoReducer(done, { type: "next" })).toBe(done);
    expect(demoReducer(done, { type: "skip" })).toBe(done);
  });

  it("goes back from done to the last stop, restarts at the first and opens one stop", () => {
    const done = run("next", "next", "next", "next", "next", "next");
    expect(demoReducer(done, { type: "back" })).toEqual({ index: 5, done: false });
    expect(demoReducer(done, { type: "restart" })).toEqual(freshDemo());
    expect(demoReducer(done, { type: "goto", index: 3 })).toEqual({ index: 3, done: false });
    expect(demoReducer(done, { type: "goto", index: 99 })).toEqual({ index: 5, done: false });
  });

  it("sends the judge to the Cloud studio with the audio library mission and says what needs a connection", () => {
    expect(STUDIO_HREF).toBe("/v2/cloud/studio");
    const all = STUDIO_LINES.join(" ");
    for (const words of ["The school audio library", "Why is this here?", "Give me a hint", "needs a connection", "works offline"]) expect(all).toContain(words);
    for (const line of STUDIO_LINES) expect(line.length).toBeLessThan(140);
  });

  it("keeps its words short and free of long dashes", () => {
    expect(LIGHTS_OUT_SUMMARY).toHaveLength(3);
    expect(MATH_STEPS).toEqual(["2x + 4 = 10", "2x = 6", "x = 3"]);
    expect(REAL_LINKS.map((l) => l.href)).toEqual(["/start", "/v2/cloud", "/teacher", "/help"]);
    for (const line of [...LIGHTS_OUT_SUMMARY, ...REAL_LINES, ...STUDIO_LINES, ...STOPS.map((x) => x.title)]) expect(line).not.toMatch(LONG_DASH);
  });
});
