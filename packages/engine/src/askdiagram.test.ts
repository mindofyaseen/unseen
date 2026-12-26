import { describe, expect, it } from "vitest";
import { assertTactileDoc } from "@unseen/tactile-schema";
import { fixtures } from "@unseen/tactile-schema/fixtures";
import { answerExactly, normalizeQuestion } from "./askdiagram";
import { presetById } from "./presets";
import { curveDoc } from "./testdocs";

const parabola = assertTactileDoc(fixtures.parabola);
const parallel = assertTactileDoc(fixtures.parallelResistors);
const sineCosine = assertTactileDoc(fixtures.sineCosine);
const series = presetById("preset-series-circuit")!.doc;
const triangle = presetById("preset-right-triangle")!.doc;
const say = (doc: Parameters<typeof answerExactly>[0], q: string, opts?: Parameters<typeof answerExactly>[2]) => answerExactly(doc, q, opts)?.say ?? null;

describe("normalizeQuestion", () => {
  it("turns spoken numbers into digits", () => {
    expect(normalizeQuestion("What is the slope at x = minus two point five?")).toBe("what is the slope at x equals -2.5");
    expect(normalizeQuestion("when X is negative 3")).toBe("when x is -3");
    expect(normalizeQuestion("at x equals thirteen")).toBe("at x equals 13");
    expect(normalizeQuestion("at x equals minus point five")).toBe("at x equals -0.5");
  });
});

describe("answerExactly: functions", () => {
  it("computes value and slope at a point", () => {
    expect(say(parabola, "what is y when x is 4")).toBe("At x equals 4, y is 3.");
    expect(say(parabola, "what is the slope at x equals 3")).toBe("The slope at x equals 3 is 2. The curve is going up there.");
    expect(say(parabola, "how steep is it at x = 2")).toBe("The slope at x equals 2 is 0. It is flat there.");
    expect(answerExactly(parabola, "slope at x equals 0")?.focus?.at).toEqual([0, 3]);
  });

  it("uses the cursor for here", () => {
    expect(say(parabola, "what is the slope here", { cursor: [1, 0] })).toBe("The slope at x equals 1 is minus 2. The curve is going down there.");
  });

  it("finds roots, the y intercept and the lowest point", () => {
    expect(say(parabola, "where does the curve cross the x axis")).toBe("It crosses the x axis 2 times, at x equals 1 and 3.");
    expect(say(parabola, "what is the y intercept")).toBe("It crosses the y axis at y equals 3.");
    expect(say(parabola, "where is the lowest point")).toBe("The vertex, the lowest point is at 2, minus 1.");
    expect(say(parabola, "what is the highest point")).toBe("The curve has no highest point in this view; it keeps going toward the edge.");
  });

  it("follows the live params", () => {
    expect(say(parabola, "what is the y intercept", { params: { c: 5 } })).toBe("It crosses the y axis at y equals 5.");
  });

  it("finds where two curves meet", () => {
    expect(say(sineCosine, "where do they meet")).toBe("They meet at 0.79, 0.71 and 3.93, minus 0.71.");
  });

  it("knows only the meeting points in view, like the L key", () => {
    // They meet at 1, 1 and, far above the plot, at 100, 10000.
    const doc = curveDoc(["x^2", "101*x - 100"], { x: [-10, 200], y: [-10, 10] });
    expect(say(doc, "where do they meet")).toBe("They meet at 1, 1.");
  });

  it("answers for three curves with their names", () => {
    const doc = curveDoc(["x", "2 - x", "3"], { y: [-5, 5], x: [-5, 5] });
    expect(say(doc, "where do they meet")).toBe("f1 meets f2 at 1, 1. f1 meets f3 at 3, 3. f2 meets f3 at minus 1, 3.");
  });

  it("names the first and the last of very many places", () => {
    expect(say(curveDoc("sin(50*x)", { y: [-2, 2] }), "where are the roots")).toBe("It crosses the x axis 319 times, at x equals minus 9.99 first and at 9.99 last.");
    expect(say(curveDoc("sin(3*x)", { y: [-2, 2] }), "where are the turning points")).toBe("There are 20, at minus 9.95, 1 first and at 9.95, minus 1 last.");
  });

  it("says when a curve lies on the axis", () => {
    expect(say(curveDoc("max(0, x)"), "where are the roots")).toBe("Lies on the x axis from x equals minus 10 to 0. Leaves the x axis at x equals 0.");
  });

  it("uses the figures the axis needs", () => {
    const doc = curveDoc("0.002 * x", { x: [0, 5], y: [0, 0.01] });
    expect(say(doc, "what is y when x is 2")).toBe("At x equals 2, y is 0.004.");
  });
});

describe("answerExactly: circuits", () => {
  it("answers current, voltage, power and totals", () => {
    expect(say(series, "what is the current through R2")).toBe("The current through R2 is 40 milliamps.");
    expect(say(series, "voltage across resistor 1")).toBe("The voltage across R1 is 8 volts.");
    expect(say(series, "how much power does R1 use")).toBe("R1 uses 320 milliwatts.");
    expect(say(series, "what is the total resistance")).toBe("The total resistance is 300 ohms.");
    expect(say(parallel, "how much current does the battery supply")).toBe("The battery supplies 135 milliamps in total.");
    expect(say(parallel, "current in r1")).toBe("The current through R1 is 90 milliamps.");
    expect(answerExactly(parallel, "current in r1")?.focus?.at).toEqual([4, 2]);
  });

  it("asks the tutor when a current question is ambiguous", () => {
    expect(answerExactly(parallel, "what is the current")).toBeNull();
  });
});

describe("answerExactly: shapes", () => {
  it("answers angles, sides, area and kind", () => {
    expect(say(triangle, "what is angle a")).toBe("Angle A is 90 degrees.");
    expect(say(triangle, "where is the right angle")).toBe("The right angle is at corner A.");
    expect(say(triangle, "how long is side BC")).toBe("Side BC is 5 long.");
    expect(say(triangle, "what is the hypotenuse")).toBe("The longest side is BC, 5 long.");
    expect(say(triangle, "what is the area")).toBe("The area is 6 square units.");
    expect(say(triangle, "what is the perimeter")).toBe("The perimeter is 12.");
    expect(say(triangle, "what kind of shape is this")).toBe("It is a scalene right triangle.");
  });
});

describe("answerExactly: everything else", () => {
  it("returns null so the tutor can answer", () => {
    expect(answerExactly(parabola, "why does it open upward")).toBeNull();
    expect(answerExactly(series, "why is the current the same everywhere")).toBeNull();
    expect(answerExactly(triangle, "who discovered triangles")).toBeNull();
  });
});
