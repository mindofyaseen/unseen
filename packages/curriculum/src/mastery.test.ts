import { describe, expect, it } from "vitest";
import { MASTERY_SCORE, TOPICS, answerPhrases, createProgressStore, emptyProgress, givesAnswerAway, hintFor, markStudied, nextStep, recordAttempt, speakProgress, stageOf, topicById } from "./index";
import type { HintRung, KeyValueStorage } from "./index";

const hyperbola = topicById("g11-math-hyperbola")!;
const [p1, p2] = hyperbola.practice;

describe("mastery stages", () => {
  it("moves from new to studied to practising to mastered", () => {
    let p = emptyProgress();
    expect(stageOf(hyperbola, p)).toBe("new");
    expect(nextStep(hyperbola, p)).toEqual({ kind: "study" });
    p = markStudied(p);
    expect(stageOf(hyperbola, p)).toBe("studied");
    expect(nextStep(hyperbola, p)).toMatchObject({ kind: "practice", index: 0 });
    for (const t of hyperbola.practice) p = recordAttempt(p, t.id, 100, 0);
    expect(stageOf(hyperbola, p)).toBe("mastered");
    expect(nextStep(hyperbola, p)).toEqual({ kind: "done" });
  });

  it("does not count a score reached with hints toward mastery", () => {
    let p = markStudied(emptyProgress());
    for (const t of hyperbola.practice) p = recordAttempt(p, t.id, 100, 2);
    expect(stageOf(hyperbola, p)).toBe("practising");
    expect(p.practice[p1!.id]).toEqual({ best: 100, bestUnaided: 0, attempts: 1, hints: 2 });
    p = recordAttempt(p, p1!.id, MASTERY_SCORE, 0);
    expect(nextStep(hyperbola, p)).toMatchObject({ kind: "practice", practiceId: p2!.id });
  });

  it("keeps the best score, clamps bad input and never changes the input", () => {
    const a = emptyProgress();
    const b = recordAttempt(a, p1!.id, 150, -3);
    expect(a.practice).toEqual({});
    expect(b.practice[p1!.id]).toEqual({ best: 100, bestUnaided: 100, attempts: 1, hints: 0 });
    const c = recordAttempt(b, p1!.id, Number.NaN, 0);
    expect(c.practice[p1!.id]!.best).toBe(100);
    expect(c.practice[p1!.id]!.attempts).toBe(2);
  });

  it("speaks progress in one line", () => {
    expect(speakProgress(hyperbola, undefined)).toMatch(/not started/);
    const p = recordAttempt(emptyProgress(), p1!.id, 90, 0);
    expect(speakProgress(hyperbola, p)).toMatch(/1 of \d practice tasks mastered\. Next: practice task 2/);
  });
});

describe("browser progress store", () => {
  const memory = (): KeyValueStorage & { data: Map<string, string> } => {
    const data = new Map<string, string>();
    return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) };
  };

  it("keeps progress across stores on the same storage", () => {
    const s = memory();
    createProgressStore(s).studied(hyperbola.id);
    createProgressStore(s).attempt(hyperbola.id, p1!.id, 85, 0);
    const p = createProgressStore(s).get(hyperbola.id);
    expect(p.studied).toBe(true);
    expect(p.practice[p1!.id]!.bestUnaided).toBe(85);
  });

  it("drops corrupt data instead of throwing, and clears", () => {
    const s = memory();
    s.setItem("unseen.progress.v1", "{not json");
    expect(createProgressStore(s).all()).toEqual({});
    s.setItem("unseen.progress.v1", JSON.stringify({ a: { studied: true, practice: { x: { best: "9" } } } }));
    expect(createProgressStore(s).get("a")).toEqual({ studied: true, practice: {} });
    createProgressStore(s).clear();
    expect(s.data.size).toBe(0);
  });
});

describe("hint ladder", () => {
  it("gives three rungs for every practice task, and only rung 3 states the answer", () => {
    for (const t of TOPICS) {
      for (const p of t.practice) {
        const phrases = answerPhrases(t, p);
        for (const rung of [1, 2, 3] as HintRung[]) {
          const h = hintFor(t, p, rung);
          expect(h.text.length, `${p.id} ${rung}`).toBeGreaterThan(20);
          expect(h.text, `${p.id} ${rung}`).not.toMatch(/NaN|\[object|^undefined| undefined[.,]? (?!here)/);
          if (rung < 3) expect(givesAnswerAway(h.text, phrases), `${p.id} rung ${rung}: ${h.text}`).toBe(false);
        }
        if (phrases.length) expect(givesAnswerAway(hintFor(t, p, 3).text, phrases), `${p.id} rung 3`).toBe(true);
      }
    }
  });

  it("names the kind and region at rung 2 and the exact step at rung 3", () => {
    expect(hintFor(hyperbola, p1!, 2).text).toMatch(/^Mark 2 points\. Look for a vertex/);
    expect(hintFor(hyperbola, p1!, 3).text).toMatch(/^Worked step: press L to reach each of these and press M on it: minus 2, 0; then 2, 0. Then submit.$/);
    const limits = topicById("u-math-limits")!;
    expect(hintFor(limits, limits.practice[0]!, 3).text).toBe('Worked step: press L until you hear "The hole at 0 comma 1. The limit is 1 but the function is undefined here". That point is at 0, 1. Stay there and submit.');
  });

  it("detects an answer given away, ignoring case and spacing", () => {
    expect(givesAnswerAway("It is at  2,  0 exactly", ["2, 0"])).toBe(true);
    expect(givesAnswerAway("Listen for the high point", ["2, 0"])).toBe(false);
  });
});
