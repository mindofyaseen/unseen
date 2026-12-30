import { describe, expect, it } from "vitest";
import { checkWords, fileName, stamp, workingText } from "./working";

const at = new Date(2027, 0, 3, 9, 5);

describe("workingText", () => {
  it("writes the title, each step with its check and the time", () => {
    const text = workingText({ title: "Sample", steps: ["2x + 4 = 10", "2x = 6", "x = 4", "x > 1"], checks: [null, "consistent", "inconsistent", "unknown"], at });
    expect(text.split("\n")).toEqual([
      "Homework: Sample",
      "Step 1: 2x + 4 = 10",
      "Step 2: 2x = 6 (follows from step 1)",
      "Step 3: x = 4 (does not follow)",
      "Step 4: x > 1 (cannot tell)",
      "Sent from Unseen at 09:05, 3 Jan 2027",
    ]);
  });

  it("works with no steps", () => {
    expect(workingText({ title: "T", steps: [], checks: [], at })).toBe("Homework: T\nSent from Unseen at 09:05, 3 Jan 2027");
  });

  it("treats a missing check as no check", () => {
    expect(workingText({ title: "T", steps: ["a = 1", "a = 1"], checks: [], at })).toContain("Step 2: a = 1\n");
  });
});

describe("helpers", () => {
  it("names each check kind", () => {
    expect(checkWords("consistent", 3)).toBe("follows from step 2");
    expect(checkWords("inconsistent", 2)).toBe("does not follow");
    expect(checkWords("unknown", 2)).toBe("cannot tell");
    expect(checkWords("consistent", 1)).toBeNull();
    expect(checkWords(null, 4)).toBeNull();
  });

  it("stamps the time and makes a safe file name", () => {
    expect(stamp(new Date(2026, 11, 30, 23, 59))).toBe("23:59, 30 Dec 2026");
    expect(fileName("Sample: quadratic functions")).toBe("sample-quadratic-functions-working.txt");
    expect(fileName("!!!")).toBe("homework-working.txt");
  });
});
