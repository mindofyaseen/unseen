import { describe, expect, it } from "vitest";
import { addStep, checkStep, emptyScratchpad, undo, type ScratchpadState } from "@/core/v2/scratchpad";
import { checkAllText, clearAll, isTextField, keyAction, readSaved, spokenToMath, verdictText, writeSaved } from "./useScratchpad";

const withSteps = (...texts: string[]): ScratchpadState =>
  texts.reduce((st, t) => {
    const r = addStep(st, t);
    if (!r.ok) throw new Error(r.reason);
    return r.state;
  }, emptyScratchpad());

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};

const key = (over: Partial<KeyboardEvent>) =>
  ({ key: "", code: "", altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, ...over }) as KeyboardEvent;

describe("saving", () => {
  it("round trips through storage", () => {
    const store = memory();
    const st = withSteps("2x + 3 = 7", "2x = 4");
    writeSaved(store, "k", st);
    expect(readSaved(store, "k").steps.map((x) => x.text)).toEqual(["2x + 3 = 7", "2x = 4"]);
  });
  it("tolerates missing, broken and wrong data", () => {
    const store = memory();
    expect(readSaved(store, "k").steps).toEqual([]);
    store.m.set("k", "{not json");
    expect(readSaved(store, "k").steps).toEqual([]);
    store.m.set("k", JSON.stringify({ steps: "nope" }));
    expect(readSaved(store, "k").steps).toEqual([]);
    expect(readSaved(null, "k").steps).toEqual([]);
  });
  it("ignores a storage that throws", () => {
    const bad = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("full"); } };
    expect(readSaved(bad, "k").steps).toEqual([]);
    expect(() => writeSaved(bad, "k", emptyScratchpad())).not.toThrow();
  });
});

describe("clearAll", () => {
  it("clears and undo brings the steps back", () => {
    const r = clearAll(withSteps("x = 1", "x = 1"));
    expect(r.ok && r.state.steps).toEqual([]);
    const back = undo(r.state);
    expect(back.state.steps).toHaveLength(2);
  });
  it("says so when there is nothing to clear", () => {
    expect(clearAll(emptyScratchpad()).ok).toBe(false);
  });
});

describe("verdicts", () => {
  it("speaks each verdict calmly", () => {
    expect(verdictText(checkStep("2x + 3 = 7", "2x = 4"))).toBe("This step follows from the last one.");
    expect(verdictText(checkStep("2x = 4", "x = 3"))).toBe("This step does not follow. Try x = 2.");
    expect(verdictText({ verdict: "inconsistent", reason: "" })).toBe("This step does not follow.");
    expect(verdictText(checkStep("hello", "x = 2"))).toBe("I cannot check this step for sure.");
  });
  it("checks every pair of steps", () => {
    expect(checkAllText(withSteps("x = 1"))).toBe("Add at least two steps to check them.");
    expect(checkAllText(withSteps("2x + 3 = 7", "2x = 4", "x = 2"))).toMatch(/^No step was found wrong\. Step 2: This step follows/);
    expect(checkAllText(withSteps("2x + 3 = 7", "2x = 4", "x = 3"))).toMatch(/^1 step does not follow\..*Step 3: This step does not follow\. Try x = 2\./);
  });
});

describe("spokenToMath", () => {
  it("turns dictated math into symbols", () => {
    expect(spokenToMath("two x plus three equals seven")).toBe("2 x + 3 = 7");
    expect(spokenToMath("X squared minus four is equal to zero")).toBe("x^2 - 4 = 0");
    expect(spokenToMath("ten divided by five")).toBe("10 / 5");
  });
  it("gives text the checker can read", () => {
    expect(checkStep(spokenToMath("two x plus three equals seven"), spokenToMath("two x equals four")).verdict).toBe("consistent");
  });
});

describe("keyAction", () => {
  it("maps Alt with a digit to recall or read all", () => {
    expect(keyAction(key({ altKey: true, code: "Digit2", key: "2" }), false)).toEqual({ kind: "recall", index: 2 });
    expect(keyAction(key({ altKey: true, code: "Digit2", key: "™" }), true)).toEqual({ kind: "recall", index: 2 });
    expect(keyAction(key({ altKey: true, code: "Digit0", key: "0" }), false)).toEqual({ kind: "readAll" });
  });
  it("maps undo and redo only outside text fields", () => {
    expect(keyAction(key({ ctrlKey: true, key: "z" }), false)).toEqual({ kind: "undo" });
    expect(keyAction(key({ ctrlKey: true, key: "y" }), false)).toEqual({ kind: "redo" });
    expect(keyAction(key({ ctrlKey: true, shiftKey: true, key: "Z" }), false)).toEqual({ kind: "redo" });
    expect(keyAction(key({ ctrlKey: true, key: "z" }), true)).toBeNull();
    expect(keyAction(key({ key: "z" }), false)).toBeNull();
  });
  it("knows a text field", () => {
    expect(isTextField(null)).toBe(false);
    expect(isTextField({ tagName: "INPUT" } as Element)).toBe(true);
    expect(isTextField({ tagName: "BUTTON" } as Element)).toBe(false);
  });
});
