import { describe, expect, it } from "vitest";
import { Explorer, buildTour, functionOf, gradeHomework, normalizedDistance } from "@unseen/engine";
import type { HomeworkAnswer } from "@unseen/engine";
import { LEVELS, SUBJECTS, TOPICS, TOPIC_ID, curriculumTree, levelFromPhrase, matchTopic, matchTopics, topicById } from "./index";

describe("curriculum invariants", () => {
  it("has 40 or more topics with unique, well formed ids", () => {
    expect(TOPICS.length).toBeGreaterThanOrEqual(40);
    const ids = TOPICS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(TOPIC_ID);
    for (const t of TOPICS) expect(t.doc.id).toBe(t.id);
  });

  it("speaks of the place the point stands at, once, wherever L goes along a curve", () => {
    for (const { doc } of TOPICS) {
      const e = new Explorer(doc);
      let said = "";
      e.on("speech", (s) => (said = s.text));
      for (let curve = 0; e.currentMode === "trace" && curve < doc.elements.filter((el) => el.type === "function").length; curve++) {
        const round = new Map<string, [number, number]>();
        for (let i = 0; i < 60; i++) {
          e.command({ type: "nextLandmark" });
          const here = e.position;
          if (round.has(said)) break;
          const told = e.landmarks.filter((l) => l.say && said.includes(l.say.replace(/\.$/, "")));
          const off = told.length > 0 && told.every((l) => normalizedDistance(l.at, here, doc.space) > 0.01);
          expect(off, `${doc.id}: "${said}" at ${here}`).toBe(false);
          const again = [...round].find(([, p]) => normalizedDistance(p, here, doc.space) < 0.005);
          expect(again, `${doc.id}: "${said}" after "${again?.[0]}"`).toBeUndefined();
          round.set(said, here);
        }
        e.command({ type: "nextElement" });
      }
    }
  });

  it("covers every level and every subject at each school level", () => {
    for (const l of LEVELS) expect(TOPICS.some((t) => t.level === l.id)).toBe(true);
    for (const l of LEVELS.filter((x) => x.id !== "university")) for (const s of SUBJECTS) expect(TOPICS.some((t) => t.level === l.id && t.subject === s.id), `${l.id} ${s.id}`).toBe(true);
  });

  it("gives every topic objectives, a study script, a summary and 2 or 3 practice tasks", () => {
    for (const t of TOPICS) {
      expect(t.objectives.length, t.id).toBeGreaterThan(0);
      expect(t.study.length, t.id).toBeGreaterThanOrEqual(2);
      expect(t.doc.narration?.summary?.length ?? 0, t.id).toBeGreaterThan(10);
      expect(t.practice.length, t.id).toBeGreaterThanOrEqual(2);
      expect(t.practice.length, t.id).toBeLessThanOrEqual(3);
      expect(t.doc.landmarks.length, t.id).toBeGreaterThan(0);
    }
  });

  it("puts every landmark that is on a function curve exactly on that curve", () => {
    for (const t of TOPICS) {
      const scope = Object.fromEntries(t.doc.params.map((p) => [p.id, p.value]));
      for (const l of t.doc.landmarks) {
        for (const on of l.on ?? []) {
          const el = t.doc.elements.find((e) => e.id === on);
          if (!el || el.type !== "function") continue;
          const y = functionOf(el.expr, scope)(l.at[0]);
          const tol = Math.max(1e-3, (t.doc.space.y.max - t.doc.space.y.min) * 2e-3);
          expect(Math.abs(y - l.at[1]), `${t.id} ${l.id} on ${on}`).toBeLessThan(tol);
        }
      }
    }
  });

  it("scores 100 for a perfect answer to every practice task", () => {
    for (const t of TOPICS) {
      for (const p of t.practice) {
        const target = p.task.target as Record<string, unknown>;
        const answer: HomeworkAnswer = {
          cursor: p.task.kind === "move_landmark" ? (target.at as [number, number]) : [0, 0],
          marks: p.task.kind === "mark_points" ? (target.points as [number, number][]) : [],
          params: p.task.kind === "set_params" ? (target.values as Record<string, number>) : {},
          edges: p.task.kind === "connect" ? (target.edges as [string, string][]) : [],
        };
        expect(gradeHomework(t.doc, p.task, answer).score, `${p.id}`).toBe(100);
      }
    }
  });

  it("builds a spoken tour for every topic", () => {
    for (const t of TOPICS) expect(buildTour(t.doc).length, t.id).toBeGreaterThan(1);
  });

  it("builds the tree with every topic once", () => {
    const tree = curriculumTree();
    const n = tree.levels.flatMap((l) => l.subjects.flatMap((s) => s.topics)).length;
    expect(n).toBe(TOPICS.length);
    expect(tree.topicCount).toBe(TOPICS.length);
  });
});

describe("analytic checks", () => {
  const at = (topic: string, id: string) => topicById(topic)!.doc.landmarks.find((l) => l.id === id)!.at;

  it("hyperbola: vertices at plus and minus 2, foci at plus and minus root 13", () => {
    expect(at("g11-math-hyperbola", "v-right")).toEqual([2, 0]);
    expect(at("g11-math-hyperbola", "focus-right")[0]).toBeCloseTo(Math.sqrt(4 + 9), 3);
  });

  it("ellipse foci at plus and minus 4", () => {
    expect(at("g11-math-ellipse", "focus-right")[0]).toBeCloseTo(Math.sqrt(25 - 9), 6);
  });

  it("quadratic roots 1 and 3, vertex 2, -1", () => {
    const [r1, r2] = [at("g9-math-quadratic-graphs", "f-root1"), at("g9-math-quadratic-graphs", "f-root2")];
    expect(r1[0]).toBeCloseTo(1, 3);
    expect(r2[0]).toBeCloseTo(3, 3);
    expect(at("g9-math-quadratic-graphs", "f-vertex")[0]).toBeCloseTo(2, 3);
  });

  it("simultaneous equations meet at 1, 3", () => {
    const p = at("g9-math-simultaneous-equations", "f1-f2-x1");
    expect(p[0]).toBeCloseTo(1, 3);
    expect(p[1]).toBeCloseTo(3, 3);
  });

  it("projectile range is v squared over g", () => {
    expect(at("g11-physics-projectile-motion", "land")[0]).toBeCloseTo(225 / 9.8, 3);
  });

  it("series parallel circuit: 2 amps through R1", () => {
    const r1 = topicById("g11-physics-series-parallel-circuit")!.doc.landmarks.find((l) => l.id === "r1-i")!;
    expect(r1.say).toMatch(/2 amp/);
  });
});

describe("matching spoken requests", () => {
  it("finds the hyperbola from a full sentence", () => {
    expect(matchTopic("I want to study grade 11 math hyperbola")?.id).toBe("g11-math-hyperbola");
    expect(matchTopic("teach me hyperbolas")?.id).toBe("g11-math-hyperbola");
  });

  it("uses the level to pick between similar topics", () => {
    expect(matchTopic("grade 9 circle")?.id).toBe("g10-math-circle-graph");
    expect(matchTopic("a level circle centre and radius")?.id).toBe("g11-math-circle-centre-radius");
  });

  it("matches common topics", () => {
    expect(matchTopic("pythagoras theorem")?.id).toBe("g9-math-pythagoras");
    expect(matchTopic("ohm's law")?.id).toBe("g9-physics-ohms-law");
    expect(matchTopic("binary search tree")?.id).toBe("g10-cs-binary-search-tree");
    expect(matchTopic("normal distribution")?.id).toBe("g12-stats-normal-distribution");
    expect(matchTopic("big o notation")?.id).toBe("u-cs-big-o");
  });

  it("returns nothing for unrelated or empty phrases", () => {
    expect(matchTopic("grade 11 math")).toBeNull();
    expect(matchTopic("what is the weather")).toBeNull();
    expect(matchTopics("")).toEqual([]);
  });

  it("reads levels from grade numbers and words", () => {
    expect(levelFromPhrase("grade eleven")).toBe("grade-11-12");
    expect(levelFromPhrase("10th class")).toBe("grade-9-10");
    expect(levelFromPhrase("o level")).toBe("grade-9-10");
    expect(levelFromPhrase("university")).toBe("university");
  });
});
