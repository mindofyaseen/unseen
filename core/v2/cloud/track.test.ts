import { describe, expect, it } from "vitest";
import { LONG_DASH, byId } from "./index";
import { BOX_INTERVAL, DOMAINS, NOTICE, QUESTIONS, TrackError, answer, loadTrack, newTrack, nextQuestions, nextSession, progress, retention, saveTrack } from "./track";

const wrongOf = (id: string) => QUESTIONS.find((x) => x.id === id)!.choices.find((c) => c !== QUESTIONS.find((x) => x.id === id)!.answer)!;
const rightOf = (id: string) => QUESTIONS.find((x) => x.id === id)!.answer;

describe("cloud career track questions", () => {
  it("has exactly 30 questions with unique ids in all four domains, at least 5 each", () => {
    expect(QUESTIONS).toHaveLength(30);
    expect(new Set(QUESTIONS.map((x) => x.id)).size).toBe(30);
    for (const d of DOMAINS) expect(QUESTIONS.filter((x) => x.domain === d).length).toBeGreaterThanOrEqual(5);
  });

  it("keeps the answer among 3 or 4 unique choices and does not always put it first", () => {
    for (const x of QUESTIONS) {
      expect(x.choices.length).toBeGreaterThanOrEqual(3);
      expect(x.choices.length).toBeLessThanOrEqual(4);
      expect(new Set(x.choices).size).toBe(x.choices.length);
      expect(x.choices).toContain(x.answer);
    }
    expect(QUESTIONS.filter((x) => x.choices[0] === x.answer).length).toBeLessThan(20);
  });

  it("links only to services that exist in the catalog", () => {
    for (const x of QUESTIONS) for (const id of x.relatedServiceIds) expect(byId(id), `${x.id} ${id}`).toBeDefined();
  });

  it("speaks plainly: short explanations, no long dashes and no symbols", () => {
    const symbols = /[%&/\\|<>{}[\]#*_=+@$^~`;:]/;
    for (const x of QUESTIONS) {
      expect(x.explanation.split(/[.?!](\s|$)/).filter((s) => s && s.trim().length > 1).length).toBeLessThanOrEqual(2);
      for (const s of [x.question, x.explanation, ...x.choices]) {
        expect(LONG_DASH.test(s), s).toBe(false);
        expect(symbols.test(s), s).toBe(false);
      }
    }
    expect(LONG_DASH.test(NOTICE)).toBe(false);
    expect(NOTICE).toMatch(/not affiliated with or endorsed by AWS/);
    expect(NOTICE).toMatch(/does not certify anyone/);
  });
});

describe("Leitner scheduler", () => {
  it("starts with every question due in box 1, in track order", () => {
    const s = newTrack();
    expect(nextQuestions(s, 3).map((x) => x.id)).toEqual(QUESTIONS.slice(0, 3).map((x) => x.id));
    expect(nextQuestions(s, 100)).toHaveLength(30);
  });

  it("moves a right answer up a box and a wrong answer back to box 1", () => {
    const id = QUESTIONS[0]!.id;
    let s = answer(newTrack(), id, rightOf(id)).state;
    expect(s.cards[id]).toMatchObject({ box: 2, due: 1 + BOX_INTERVAL[2], seen: 1, correct: 1 });
    expect(nextQuestions(s, 100).some((x) => x.id === id)).toBe(false);
    s = nextSession(nextSession(s));
    expect(s.session).toBe(3);
    expect(nextQuestions(s, 1)[0]!.id).not.toBe(id);
    expect(nextQuestions(s, 100).some((x) => x.id === id)).toBe(true);
    const r = answer(s, id, 0 === QUESTIONS[0]!.choices.indexOf(rightOf(id)) ? 1 : 0);
    expect(r.correct).toBe(false);
    expect(r.say).toMatch(/^Not quite. The answer is/);
    expect(r.state.cards[id]).toMatchObject({ box: 1, due: 4, seen: 2, correct: 1 });
  });

  it("tops out at box 5 and accepts a choice by text or by index", () => {
    const id = "sc-mfa";
    let s = newTrack();
    for (let i = 0; i < 7; i++) s = answer(s, id, i % 2 ? rightOf(id) : QUESTIONS.find((x) => x.id === id)!.choices.indexOf(rightOf(id))).state;
    expect(s.cards[id]!.box).toBe(5);
    expect(() => answer(s, id, "a choice that is not there")).toThrow(TrackError);
    expect(() => answer(s, "ghost", 0)).toThrow(TrackError);
  });

  it("counts progress per domain", () => {
    let s = newTrack();
    s = answer(s, "cc-region", rightOf("cc-region")).state;
    s = answer(s, "cc-az", wrongOf("cc-az")).state;
    s = answer(s, "bp-budgets", rightOf("bp-budgets")).state;
    const p = progress(s);
    const cc = p.find((x) => x.domain === "cloud-concepts")!;
    expect(cc).toMatchObject({ total: 7, seen: 2, mastered: 0, accuracy: 0.5 });
    expect(p.find((x) => x.domain === "billing-support")).toMatchObject({ seen: 1, accuracy: 1 });
    expect(p.find((x) => x.domain === "security-compliance")!.accuracy).toBeNull();
    expect(p.reduce((n, x) => n + x.total, 0)).toBe(30);
  });

  it("records a prediction before the reveal and reports retention from recall", () => {
    let s = answer(newTrack(), "ts-s3", wrongOf("ts-s3")).state;
    s = answer(nextSession(s), "ts-s3", rightOf("ts-s3")).state;
    const r = retention(s);
    expect(r.summary).toMatchObject({ items: 1, predicted: 1, revealed: 1, predictionHitRate: 0, recallHitRate: 1, retentionDelta: 1 });
    expect(r.say.length).toBeLessThanOrEqual(4);
    expect(r.say.join(" ")).toMatch(/Spacing is working/);
  });

  it("round trips through JSON and refuses a broken state", () => {
    const s = answer(newTrack(), "cc-elasticity", rightOf("cc-elasticity")).state;
    expect(loadTrack(saveTrack(s))).toEqual(s);
    expect(() => loadTrack(JSON.stringify({ session: 0, cards: {}, gate: {} }))).toThrow();
  });
});
