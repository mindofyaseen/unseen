import { describe, expect, it } from "vitest";
import { MAX_BREATH } from "../neuro/chunker";
import {
  SCRATCHPAD_KEYS,
  addStep,
  checkArithmetic,
  checkStep,
  editStep,
  emptyScratchpad,
  listSteps,
  loadScratchpad,
  parseStep,
  rationalRoots,
  readAll,
  readStep,
  recall,
  redo,
  removeStep,
  toPoly,
  undo,
  type OpResult,
  type ScratchpadState,
} from "./index";
import { rat } from "./rational";

const ok = (r: OpResult): ScratchpadState => {
  if (!r.ok) throw new Error(r.reason);
  return r.state;
};

describe("scratchpad store", () => {
  it("adds, edits, removes and recalls steps by number", () => {
    let s = emptyScratchpad();
    s = ok(addStep(s, "2x + 3 = 13", "voice"));
    s = ok(addStep(s, "2x  =  10", "keyboard"));
    s = ok(addStep(s, "x = 5"));
    expect(listSteps(s).map((l) => [l.index, l.step.text, l.step.input])).toEqual([
      [1, "2x + 3 = 13", "voice"],
      [2, "2x = 10", "keyboard"],
      [3, "x = 5", "text"],
    ]);
    expect(recall(s, 2)?.text).toBe("2x = 10");
    expect(recall(s, 4)).toBeNull();
    expect(recall(s, 0)).toBeNull();
    expect(recall(s, 10)).toBeNull();
    s = ok(editStep(s, 3, "x = 6", "voice"));
    expect(recall(s, 3)).toMatchObject({ text: "x = 6", input: "voice" });
    const id = recall(s, 1)!.id;
    s = ok(removeStep(s, id));
    expect(s.steps.map((x) => x.text)).toEqual(["2x = 10", "x = 6"]);
    s = ok(addStep(s, "x = 5"));
    // Ids are never reused after a remove.
    expect(new Set(s.steps.map((x) => x.id)).size).toBe(3);
    expect(addStep(s, "   ").ok).toBe(false);
    expect(editStep(s, 9, "y").ok).toBe(false);
    expect(removeStep(s, "nope").ok).toBe(false);
  });

  it("undoes and redoes, and a new change clears redo", () => {
    let s = ok(addStep(emptyScratchpad(), "a = 1"));
    s = ok(addStep(s, "b = 2"));
    s = ok(editStep(s, 1, "a = 3"));
    s = ok(undo(s));
    expect(s.steps.map((x) => x.text)).toEqual(["a = 1", "b = 2"]);
    s = ok(undo(s));
    expect(s.steps.map((x) => x.text)).toEqual(["a = 1"]);
    s = ok(redo(s));
    expect(s.steps.map((x) => x.text)).toEqual(["a = 1", "b = 2"]);
    s = ok(addStep(s, "c = 4"));
    expect(redo(s).ok).toBe(false);
    s = ok(undo(ok(undo(ok(undo(s))))));
    expect(s.steps).toEqual([]);
    expect(undo(s)).toMatchObject({ ok: false, reason: "Nothing to undo." });
  });

  it("survives a save and load, and rejects a broken save", () => {
    const s = ok(addStep(ok(addStep(emptyScratchpad(), "x = 1")), "x = 2"));
    const back = loadScratchpad(JSON.parse(JSON.stringify(s)));
    expect(back).toEqual(s);
    expect(ok(undo(back)).steps).toHaveLength(1);
    expect(loadScratchpad({ steps: [{ id: "s1", text: "", input: "voice", createdSeq: 1 }], seq: 1, past: [], future: [] })).toEqual(emptyScratchpad());
    expect(loadScratchpad("junk")).toEqual(emptyScratchpad());
  });

  it("documents the keys", () => {
    expect(SCRATCHPAD_KEYS.recall).toHaveLength(9);
    expect(SCRATCHPAD_KEYS.recall[0]).toBe("Alt+1");
    expect(SCRATCHPAD_KEYS.readAll).toBe("Alt+0");
    expect(SCRATCHPAD_KEYS.names.undo).toMatch(/Undo/);
  });
});

describe("step parser", () => {
  it("reads implicit multiplication, powers and brackets", () => {
    const p = parseStep("2x(x + 1)^2 = 3");
    expect(p.variables).toEqual(["x"]);
    const poly = toPoly({ t: "bin", op: "-", a: p.left, b: p.right! }, "x")!;
    // 2x(x^2 + 2x + 1) - 3 = 2x^3 + 4x^2 + 2x - 3
    expect(poly.map((c) => Number(c.n) / Number(c.d))).toEqual([-3, 2, 4, 2]);
    expect(() => parseStep("2 = = 3")).toThrow();
    expect(() => parseStep("(x + 1")).toThrow(/bracket/);
    expect(() => parseStep("x # 2")).toThrow(/sign/);
  });

  it("finds rational roots exactly", () => {
    // 2x^2 - 3x - 2 = (2x + 1)(x - 2)
    const r = rationalRoots([rat(-2), rat(-3), rat(2)])!;
    expect(r.complete).toBe(true);
    expect(r.roots.map((x) => `${x.n}/${x.d}`).sort()).toEqual(["-1/2", "2/1"]);
    expect(rationalRoots([rat(-2), rat(0), rat(1)])).toEqual({ roots: [], complete: false });
  });
});

describe("step checker", () => {
  it("checks arithmetic exactly, without float drift", () => {
    expect(checkArithmetic("3+4=7").verdict).toBe("consistent");
    expect(checkArithmetic("3 + 4 = 8")).toMatchObject({ verdict: "inconsistent", reason: "The left side is 7 but the right side is 8." });
    expect(checkArithmetic("0.1 + 0.2 = 0.3").verdict).toBe("consistent");
    expect(checkArithmetic("1/0 = 2").verdict).toBe("unknown");
    expect(checkStep("anything", "2 × 3 = 6").verdict).toBe("consistent");
  });

  it("solves linear steps exactly", () => {
    expect(checkStep("2x + 3 = 13", "2x = 10")).toMatchObject({ verdict: "consistent", reason: "Both steps give x = 5." });
    expect(checkStep("2x = 10", "x = 5").verdict).toBe("consistent");
    expect(checkStep("3y - 1 = 1", "y = 2/3").verdict).toBe("consistent");
    expect(checkStep("x/3 + 1/6 = 1/2", "2x + 1 = 3").verdict).toBe("consistent");
    const wrong = checkStep("2x + 3 = 13", "2x = 16");
    expect(wrong.verdict).toBe("inconsistent");
    expect(wrong.reason).toBe("The last step gives x = 5, but this step gives x = 8.");
    expect(checkStep("2(x + 1) = 2x + 2", "0 = 0").verdict).toBe("consistent");
    expect(checkStep("x + 1 = x + 1", "x = 1").verdict).toBe("inconsistent");
  });

  it("compares polynomial equations by multiples and rational roots", () => {
    expect(checkStep("x^2 - 5x + 6 = 0", "(x - 2)(x - 3) = 0").verdict).toBe("consistent");
    expect(checkStep("2x^2 = 8", "x^2 = 4").verdict).toBe("consistent");
    expect(checkStep("x^2 = 4", "x = 2 ").verdict).toBe("inconsistent");
    expect(checkStep("x^2 = 4", "x = 2").witness).toBe("x = -2");
    expect(checkStep("(x - 1)^2 = 0", "x = 1").verdict).toBe("consistent");
    // x^2 = 2 has no rational roots: the checker does not guess.
    expect(checkStep("x^2 = 2", "x^2 - 2 = 0").verdict).toBe("consistent");
    expect(checkStep("x^4 = 4", "x^2 = 2").verdict).toBe("unknown");
  });

  it("samples steps that are not polynomials, and never claims consistent when unsure", () => {
    expect(checkStep("1/x = 2", "1 = 2x").verdict).toBe("unknown");
    expect(checkStep("6/x = 3", "12/x = 6").verdict).toBe("consistent");
    expect(checkStep("x + y = 5", "2x + 2y = 10").verdict).toBe("consistent");
    expect(checkStep("x + y = 5", "x = 5 - y").verdict).toBe("consistent");
    expect(checkStep("x + y = 5", "x = 5 + y").verdict).not.toBe("consistent");
    expect(checkStep("x = 2", "y = 2").verdict).not.toBe("consistent");
  });

  it("compares expressions and gives a witness when they differ", () => {
    expect(checkStep("(x + 1)^2", "x^2 + 2x + 1").verdict).toBe("consistent");
    const wrong = checkStep("(x + 1)^2", "x^2 + 1");
    expect(wrong.verdict).toBe("inconsistent");
    expect(wrong.witness).toMatch(/^x = /);
    expect(checkStep("a(b + c)", "ab + ac").verdict).toBe("consistent");
    expect(checkStep("a(b + c)", "ab + c").verdict).toBe("inconsistent");
    expect(checkStep("2x + 1 = 3", "2x").verdict).toBe("unknown");
    expect(checkStep("2x +", "x = 1")).toMatchObject({ verdict: "unknown" });
  });
});

describe("read back", () => {
  it("reads one step through the prosody compiler", () => {
    const r = readStep(2, { text: "2x = 10" });
    expect(r.plain).toBe("Step 2: 2 x, equals 10");
    expect(r.parts.map((p) => p.text)).toEqual(["Step 2:", "2", "x", "equals", "10"]);
    expect(readStep(1, { text: "then divide both sides" }).plain).toBe("Step 1: then divide both sides");
  });

  it("reads every step in breaths of at most four", () => {
    let s = emptyScratchpad();
    expect(readAll(s).breaths).toEqual([["The scratchpad is empty."]]);
    for (let i = 1; i <= 9; i++) s = ok(addStep(s, `x = ${i}`));
    const all = readAll(s);
    expect(all.breaths.flat()).toHaveLength(9);
    expect(all.breaths.every((b) => b.length <= MAX_BREATH)).toBe(true);
    expect(all.parts).toHaveLength(all.breaths.length);
  });
});
