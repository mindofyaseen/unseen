import { SOUND_LIBRARY } from "@unseen/engine";
import { describe, expect, it } from "vitest";
import { filmAnchors } from "./anchors";
import { WAVE_AT, homeClock } from "./coda";
import { cuesPassed, filmListener, noteAt, rootsCrossed } from "./cues";
import {
  CHAPTERS,
  FIELD_IDS,
  TEACH_BORN,
  W,
  curveY,
  fieldPing,
  filmWaves,
} from "./director";
import { filmCues } from "./score";

const a = filmAnchors();
const cues = filmCues(a);
const between = (from: number, to: number) =>
  cues.filter((c) => c.at > from && c.at <= to);

describe("the film's sounds", () => {
  it("are a list in the film's order, of sounds the engine has, each from its own side", () => {
    for (let i = 1; i < cues.length; i++)
      expect(cues[i]!.at).toBeGreaterThan(cues[i - 1]!.at);
    for (const c of cues) {
      expect(c.sound === "note" || c.sound in SOUND_LIBRARY).toBe(true);
      expect(Math.abs(c.pan)).toBeLessThanOrEqual(1);
    }
  });

  it("ring the vertex bell with the one wide wave from the lowest place", () => {
    const [bell, ...more] = between(0, W.travel[0]);
    expect(more).toHaveLength(0);
    expect(bell).toMatchObject({ sound: "vertex", pan: 0 });
    // The wave is there from that moment on, and not before.
    const rings = (p: number) => filmWaves(p, a).filter((w) => w.band > 0.2);
    expect(rings(bell!.at - 0.001)).toHaveLength(0);
    expect(rings(bell!.at + 0.001)).toHaveLength(1);
  });

  it("let the point call once in the dark, and each diagram answer with its own first key point", () => {
    const [call, ...answers] = between(W.release[1], W.teach[0] - 0.001);
    expect(call).toMatchObject({ at: W.turnAround[1], sound: "note" });
    expect(answers.map((c) => c.sound)).toEqual([
      "node",
      "node",
      "peak",
      "corner",
      "point",
    ]);
    FIELD_IDS.forEach((_, k) =>
      expect(answers[k]!.at).toBeCloseTo(fieldPing(k, a), 6),
    );
    // The pages stand on the right of the way.
    for (const c of answers) expect(c.pan).toBeGreaterThan(0.2);
  });

  it("sound the teacher's change once, as the wave leaves the teacher's sheet", () => {
    expect(between(W.teach[0] - 0.001, W.find[0])).toEqual([
      { at: TEACH_BORN, sound: "param", pan: 0 },
    ]);
  });

  it("ring a valley from each side of the room as the students find the lowest place, never two together", () => {
    const found = between(...W.find);
    expect(found).toHaveLength(8);
    for (const c of found) expect(c.sound).toBe("valley");
    expect(found.filter((c) => c.pan < 0)).toHaveLength(3);
    expect(found.filter((c) => c.pan > 0)).toHaveLength(3);
    for (let i = 1; i < found.length; i++)
      expect(found[i]!.at - found[i - 1]!.at).toBeGreaterThan(0.004);
  });

  it("end with one vertex bell as the last wave leaves, and then silence", () => {
    expect(between(W.find[1], 2)).toEqual([
      { at: homeClock(1, WAVE_AT), sound: "vertex", pan: 0 },
    ]);
  });

  it("stay out of the places where a chapter link lands", () => {
    for (const { jump } of CHAPTERS)
      if (jump > 0) expect(between(jump - 0.004, jump + 0.004)).toHaveLength(0);
  });
});

describe("the note of the film", () => {
  it("is the point's in Listen, the light's in Explore and the hand's in Make, and rests between them", () => {
    expect(noteAt(0.1)!.x).toBeLessThan(0);
    expect(noteAt(0.1, 3)!.x).toBeGreaterThan(0);
    expect(noteAt(0.29)!.x).toBeGreaterThan(0);
    expect(noteAt(0.52)!.x).toBeLessThan(0);
    expect(noteAt(0.52)!.gain).toBeLessThan(noteAt(0.1)!.gain);
    for (const p of [0.24, 0.35, 0.42, 0.47, 0.57, 0.65, 0.7, 0.9, 1])
      expect(noteAt(p), `at ${p}`).toBe(null);
  });

  it("falls all the way through Listen and rises all the way through Explore", () => {
    const height = (p: number) => curveY(noteAt(p)!.x);
    for (let p = 0.005; p < 0.195; p += 0.005)
      expect(height(p + 0.005)).toBeLessThan(height(p));
    for (let p = W.rise[0] + 0.002; p < W.rise[1] - 0.004; p += 0.002)
      expect(height(p + 0.002)).toBeGreaterThan(height(p));
  });

  it("drops a root where it crosses the axis, from its own side", () => {
    expect(rootsCrossed(-2.1, -1.9)).toEqual([-2]);
    expect(rootsCrossed(1.9, 2.1)).toEqual([2]);
    expect(rootsCrossed(-1.9, 1.9)).toEqual([]);
  });
});

describe("what a scroll lets you hear", () => {
  it("is what it passes going forward, once", () => {
    const at = cues[1]!.at;
    expect(cuesPassed(cues, at - 0.002, at + 0.002)).toEqual([cues[1]!]);
    expect(cuesPassed(cues, at - 0.002, at)).toEqual([cues[1]!]);
    expect(cuesPassed(cues, at, at + 0.002)).toHaveLength(0);
  });

  it("is nothing on the first step, going back or standing still", () => {
    const heard = filmListener();
    expect(heard.step(0.1, 0)).toBe(null);
    expect(heard.step(0.105, 16)).toEqual([0.1, 0.105]);
    expect(heard.step(0.105, 32)).toBe(null);
    expect(heard.step(0.1, 48)).toBe(null);
    expect(heard.step(0.102, 64)).toEqual([0.1, 0.102]);
  });

  it("is the same on a machine that draws only a few pictures a second", () => {
    const heard = filmListener();
    heard.step(0.1, 0);
    expect(heard.step(0.145, 200)).toEqual([0.1, 0.145]);
    expect(heard.step(0.19, 400)).toEqual([0.145, 0.19]);
    // From a chapter to the next is a jump, however long the page has stood still.
    expect(heard.step(0.34, 9000)).toBe(null);
  });

  it("is nothing for a jump, and nothing on the way to a chapter until the page has come to rest", () => {
    const heard = filmListener();
    heard.step(0.1, 0);
    expect(heard.step(0.3, 16)).toBe(null);
    expect(heard.step(0.302, 32)).toEqual([0.3, 0.302]);
    heard.travel(40);
    for (let i = 1; i <= 20; i++)
      expect(heard.step(0.302 + i * 0.01, 40 + i * 16)).toBe(null);
    // The page stands still; the next scroll is yours again.
    expect(heard.step(0.505, 900)).toEqual([0.502, 0.505]);
  });
});
