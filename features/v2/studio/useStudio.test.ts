import { describe, expect, it } from "vitest";
import { MISSIONS, missionById, RUBRIC } from "@/core/v2/cloud/coach";
import { errorWords, OFFLINE_WORDS, REST_WORDS } from "./api";
import { loadStudio, MAX_TURNS, missionPlan, missionWords, newStudio, partNames, planWords, saveStudio, splitLong, studioReducer, teachable, wordsVerdict } from "./useStudio";

const library = missionById("audio-library")!;
const opened = () => studioReducer(newStudio(), { kind: "open", plan: missionPlan(library) });

describe("studio reducer", () => {
  it("opens a mission with its hole cut out and no network", () => {
    const st = opened();
    expect(st.missionId).toBe("audio-library");
    expect(st.graph.nodes.length).toBe(library.plan.nodes.length - 1);
    expect(st.missing.length).toBeGreaterThan(0);
    expect(missionWords(library, st.missing)).toContain(`Your plan is missing ${st.missing.join(" and ")}. Find it and add it.`);
  });

  it("marks the plan whole once the hole is filled", () => {
    const st = opened();
    expect(studioReducer(st, { kind: "setGraph", graph: st.graph }).whole).toBe(false);
    const back = studioReducer(st, { kind: "setGraph", graph: library.plan });
    expect(back.whole).toBe(true);
    // Taking the part out again does not make it say the news a second time.
    expect(studioReducer(back, { kind: "setGraph", graph: st.graph }).whole).toBe(true);
  });

  it("climbs the hint ladder to rung 3 and no further", () => {
    let st = opened();
    for (let i = 0; i < 5; i++) st = studioReducer(st, { kind: "hint" });
    expect(st.rung).toBe(3);
    expect(studioReducer(st, { kind: "open", plan: missionPlan(library) }).rung).toBe(0);
  });

  it("keeps only the last turns", () => {
    let st = newStudio();
    for (let i = 0; i < 10; i++) st = studioReducer(st, { kind: "turns", turns: [{ role: "student", text: `q${i}` }] });
    expect(st.history).toHaveLength(MAX_TURNS);
    expect(st.history.at(-1)!.text).toBe("q9");
  });

  it("saves and loads, and starts fresh from broken storage", () => {
    const st = studioReducer(opened(), { kind: "challenge", challenge: { id: "x", before: library.plan } });
    expect(loadStudio(saveStudio(st))).toEqual(st);
    expect(loadStudio("{not json")).toEqual(newStudio());
    expect(loadStudio(JSON.stringify({ graph: 5, missionId: "nope", rung: 9 }))).toEqual(newStudio());
  });
});

describe("studio words", () => {
  it("says the coach is resting on 429 and offline otherwise", () => {
    expect(errorWords(429)).toBe(REST_WORDS);
    expect(errorWords(503)).toBe(OFFLINE_WORDS);
    expect(errorWords(0)).toBe(OFFLINE_WORDS);
  });

  it("describes a plan in a short message", () => {
    expect(planWords(newStudio().graph)).toContain("empty");
    for (const m of MISSIONS) expect(planWords(m.plan).length).toBeLessThan(560);
  });

  it("finds the ideas a plan can be explained by and marks words offline", () => {
    const ideas = teachable(library.plan);
    expect(ideas.length).toBeGreaterThan(0);
    const first = ideas[0]!.rubric;
    const n = RUBRIC[first].points.length;
    expect(wordsVerdict(first, "")).toBe(`You said 0 of ${n} points. Add this: ${RUBRIC[first].points[0]!.text}`);
    const all = RUBRIC[first].points.map((p) => p.words[0]).join(" and ");
    expect(wordsVerdict(first, all)).toContain("Well explained");
  });

  it("splits long words in Point first mode and says them whole when it is off", () => {
    const long = planWords(library.plan);
    expect(splitLong(long, false, [])).toEqual({ core: long, rest: "" });
    const p = splitLong(long, true, partNames(library.plan));
    expect(p.core.split(" ").length).toBeLessThanOrEqual(8);
    expect(p.rest.length).toBeGreaterThan(0);
    // The coach's own core from the server wins, and the whole answer waits for Say more.
    expect(splitLong("The shelf holds files.", true, [], "Shelf keeps files")).toEqual({ core: "Shelf keeps files", rest: "The shelf holds files." });
    expect(splitLong("I am not sure.", true, [])).toEqual({ core: "I am not sure.", rest: "" });
  });

  it("knows every name a part goes by", () => {
    const names = partNames(library.plan);
    expect(names.length).toBeGreaterThanOrEqual(library.plan.nodes.length);
  });
});
