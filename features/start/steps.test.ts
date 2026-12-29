import { describe, expect, it } from "vitest";
import { freshStart, headphoneAnswer, progressLabel, stepAnnouncement, stepReducer, STEPS, type StartAction, type StartState } from "./steps";

const run = (...actions: StartAction["type"][]): StartState =>
  actions.reduce((s, type) => stepReducer(s, { type } as StartAction), freshStart());

describe("first run step machine", () => {
  it("has five steps and says where you are", () => {
    expect(STEPS).toHaveLength(5);
    expect(progressLabel(1)).toBe("Step 2 of 5");
    expect(stepAnnouncement(0)).toBe("Step 1 of 5: Welcome.");
  });

  it("moves next and back without leaving the ends", () => {
    expect(run("next", "next")).toEqual({ index: 2, done: false });
    expect(run("next", "back")).toEqual({ index: 0, done: false });
    expect(run("back")).toEqual({ index: 0, done: false });
  });

  it("skips like next and finishes after the last step", () => {
    expect(run("skip")).toEqual({ index: 1, done: false });
    const done = run("skip", "skip", "skip", "skip", "skip");
    expect(done.done).toBe(true);
    expect(stepReducer(done, { type: "next" })).toBe(done);
  });

  it("goes back from done to the last step and restarts at the first", () => {
    const done = run("next", "next", "next", "next", "next");
    expect(stepReducer(done, { type: "back" })).toEqual({ index: 4, done: false });
    expect(stepReducer(done, { type: "restart" })).toEqual(freshStart());
  });

  it("gives a tip when left and right were not heard", () => {
    expect(headphoneAnswer(true)).toMatch(/right way round/);
    expect(headphoneAnswer(false)).toMatch(/swapping/);
  });
});
