import { describe, expect, it } from "vitest";
import { PredictionItemSchema } from "../neuro/prediction";
import { catalog } from "./catalog";
import { BUILDS, applyStep, emptyGraph, isUnlocked, loadProgress, markCrisis, markStory, newProgress, recordStep, saveProgress, solveStep, unlockedLevels } from "./curriculum";
import { LONG_DASH } from "./catalog";
import { validateGraph } from "./graph";
import { STORIES, allStoryText } from "./stories";

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** Catalog names with any part in brackets dropped, for example "Elastic Load Balancing". */
const serviceNames = catalog.services.map((s) => s.name.replace(/\s*\(.*\)\s*/, "").trim());

describe("Level 0 stories", () => {
  it("has four two voice stories with short lines", () => {
    expect(STORIES.map((s) => s.id)).toEqual(["rental-computer", "warehouse", "corner-shop", "token-line"]);
    for (const st of STORIES) {
      expect(new Set(st.lines.map((l) => l.speaker))).toEqual(new Set(["narrator", "student"]));
      for (const l of st.lines) {
        expect(l.voice).toBe(l.speaker === "narrator" ? "Joanna" : "Matthew");
        expect(l.text.split(" ").length).toBeLessThanOrEqual(20);
      }
    }
  });

  it("uses no ALL CAPS word and no service name", () => {
    for (const text of allStoryText()) {
      expect(text.match(/\b[A-Z]{2,}\b/g), text).toBeNull();
      for (const name of serviceNames) expect(new RegExp(`\\b${escape(name)}\\b`, "i").test(text), `${name} in: ${text}`).toBe(false);
      expect(LONG_DASH.test(text)).toBe(false);
    }
  });

  it("ends each story with a valid prediction question", () => {
    for (const st of STORIES) {
      expect(PredictionItemSchema.safeParse(st.prediction.item).success).toBe(true);
      expect(st.prediction.question.endsWith("?")).toBe(true);
    }
  });
});

describe("Level 1 builds", () => {
  it("completes all three builds one step at a time with a valid plan", () => {
    expect(BUILDS).toHaveLength(3);
    for (const build of BUILDS) {
      let g = emptyGraph();
      let i = 0;
      let done = false;
      while (!done) {
        expect(applyStep(build, i, g).pass).toBe(false);
        g = solveStep(build, i, g);
        const r = applyStep(build, i, g);
        expect(r.pass, `${build.id} step ${i}: ${r.feedback}`).toBe(true);
        i = r.nextStep;
        done = r.done;
      }
      expect(i).toBe(build.steps.length);
      expect(validateGraph(g).ok).toBe(true);
    }
  });

  it("gives the hint and stays on the step when it is not done", () => {
    const b = BUILDS[0]!;
    const r = applyStep(b, 0, emptyGraph());
    expect(r).toMatchObject({ pass: false, nextStep: 0, done: false, say: b.steps[0]!.hint });
  });

  it("explains a link the rules block", () => {
    const b = BUILDS[2]!;
    const g = { nodes: [{ id: "visitor", actor: "user" }, { id: "notebook", service: "dynamodb" }, { id: "worker", service: "lambda" }], edges: [] };
    const step = b.steps.findIndex((s) => "connect" in s.expect && s.expect.connect[1] === "database");
    expect(applyStep(b, step, g).pass).toBe(false);
  });
});

describe("Levels and progress", () => {
  it("unlocks levels in order and survives a save and load", () => {
    let p = newProgress();
    expect(unlockedLevels(p)).toEqual([0]);
    for (const s of STORIES) p = markStory(p, s.id);
    expect(isUnlocked(p, 1)).toBe(true);
    expect(isUnlocked(p, 2)).toBe(false);
    for (const b of BUILDS) p = recordStep(p, b.id, { pass: true, feedback: "", nextStep: b.steps.length, done: true, say: "" });
    expect(unlockedLevels(p)).toEqual([0, 1, 2]);
    p = markCrisis(markCrisis(markCrisis(p, "a"), "b"), "b");
    expect(isUnlocked(p, 3)).toBe(false);
    p = markCrisis(p, "c");
    expect(unlockedLevels(loadProgress(saveProgress(p)))).toEqual([0, 1, 2, 3]);
    expect(loadProgress("not json")).toEqual(newProgress());
  });
});
