import { describe, expect, it } from "vitest";
import { emptyGraph } from "@/core/v2/cloud";
import {
  initialSession,
  LIMIT_MS,
  parseBest,
  recordBest,
  sessionReducer as r,
  spokenDuration,
  TIME_UP,
  WARN_MINUTE,
  WARN_TEN,
  type Session,
} from "./session";
import { BUILD, isVertex, parsePoint, READING, tryMove, type CloudMove } from "./tasks";

const started = (): Session => r(initialSession(), { type: "start", task: "curve", at: 1000 });

describe("lights out session", () => {
  it("starts in the dark with a clean count", () => {
    const s = started();
    expect(s.phase).toBe("dark");
    expect(s.task).toBe("curve");
    expect(s.tries).toBe(0);
    expect(s.ending).toBeNull();
  });

  it("warns once at one minute and once at ten seconds left", () => {
    let s = started();
    s = r(s, { type: "tick", at: 1000 + 30_000 });
    expect(s.say).toBe("");
    s = r(s, { type: "tick", at: 1000 + 60_000 });
    expect(s.say).toBe(WARN_MINUTE);
    const id = s.sayId;
    s = r(s, { type: "tick", at: 1000 + 61_000 });
    expect(s.sayId).toBe(id);
    s = r(s, { type: "tick", at: 1000 + 110_000 });
    expect(s.say).toBe(WARN_TEN);
    expect(s.sayId).toBe(id + 1);
    s = r(s, { type: "tick", at: 1000 + LIMIT_MS });
    expect(s.phase).toBe("end");
    expect(s.ending).toBe("time");
    expect(s.say).toBe(TIME_UP);
    expect(s.elapsedMs).toBe(LIMIT_MS);
  });

  it("jumps straight to the ten second warning after a long pause", () => {
    const s = r(started(), { type: "tick", at: 1000 + 115_000 });
    expect(s.say).toBe(WARN_TEN);
    expect(s.warnedMinute).toBe(true);
  });

  it("counts wrong answers and ends solved with the time taken", () => {
    let s = r(started(), { type: "wrong", at: 5000 });
    s = r(s, { type: "wrong", at: 6000 });
    s = r(s, { type: "solve", at: 46_000 });
    expect(s).toMatchObject({ phase: "end", ending: "solved", tries: 2, elapsedMs: 45_000 });
    expect(r(s, { type: "wrong", at: 50_000 }).tries).toBe(2);
  });

  it("stops and gives up with the lights back on", () => {
    expect(r(started(), { type: "stop", at: 11_000 })).toMatchObject({ phase: "end", ending: "stopped", elapsedMs: 10_000 });
    expect(r(started(), { type: "give-up", at: 21_000 })).toMatchObject({ phase: "end", ending: "gave-up" });
  });

  it("ignores moves before start and goes back to the intro on again", () => {
    expect(r(initialSession(), { type: "solve", at: 1 })).toEqual(initialSession());
    const back = r(r(started(), { type: "stop", at: 2000 }), { type: "again" });
    expect(back.phase).toBe("intro");
    expect(back.task).toBeNull();
  });

  it("keeps the best solved time per task", () => {
    const solved = r(started(), { type: "solve", at: 31_000 });
    const best = recordBest({}, solved);
    expect(best).toEqual({ curve: 30_000 });
    const slower = r(started(), { type: "solve", at: 61_000 });
    expect(recordBest(best, slower)).toBe(best);
    expect(recordBest(best, r(started(), { type: "stop", at: 2000 }))).toBe(best);
    expect(parseBest(JSON.stringify(best))).toEqual(best);
    expect(parseBest("not json")).toEqual({});
    expect(parseBest('{"curve":-4,"cloud":"x"}')).toEqual({});
  });

  it("says durations in plain words", () => {
    expect(spokenDuration(40_000)).toBe("40 seconds");
    expect(spokenDuration(65_000)).toBe("1 minute 5 seconds");
    expect(spokenDuration(120_000)).toBe("2 minutes");
  });
});

describe("lights out tasks", () => {
  it("reads the vertex in many spoken forms", () => {
    expect(parsePoint("(2, -1)")).toEqual([2, -1]);
    expect(parsePoint("2 minus 1")).toEqual([2, -1]);
    expect(parsePoint("x = 2, y = negative 1")).toEqual([2, -1]);
    expect(isVertex("2, -1")).toBe(true);
    expect(isVertex("1, 0")).toBe(false);
    expect(isVertex("hello")).toBe(false);
  });

  it("builds the static website by spoken steps and keeps no wrong part", () => {
    let graph = emptyGraph();
    let step = 0;
    const wrong = tryMove(graph, step, { add: "database" });
    expect(wrong.result.pass).toBe(false);
    expect(wrong.graph.nodes).toHaveLength(0);
    const moves: CloudMove[] = [{ add: "visitor" }, { add: "storage" }, { add: "cdn" }, { link: ["visitor", "cdn"] }, { link: ["cdn", "storage"] }];
    let done = false;
    for (const m of moves) {
      const out = tryMove(graph, step, m);
      expect(out.result.pass).toBe(true);
      ({ graph, step } = out);
      done = out.result.done;
    }
    expect(done).toBe(true);
    expect(step).toBe(BUILD.steps.length);
  });

  it("reads the passage, then the question and four choices", () => {
    expect(READING.at(-5)).toMatch(/^Question\./);
    expect(READING.at(-1)).toMatch(/^Choice D\./);
  });
});
