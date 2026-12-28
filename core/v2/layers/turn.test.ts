import { describe, expect, it } from "vitest";
import { presetById } from "@unseen/engine";
import type { TactileDoc } from "@unseen/tactile-schema";
import { vertexMeaning } from "./turn";

const parabola = presetById("fixture-parabola")!.doc as TactileDoc;
const flipped: TactileDoc = { ...parabola, elements: parabola.elements.map((e) => (e.type === "function" ? { ...e, expr: "-(x^2 - 4x + 3)" } : e)) };

describe("what a vertex is", () => {
  it("says the lowest point of a parabola that opens up and the highest of one that opens down", () => {
    expect(vertexMeaning(parabola, { kind: "vertex", at: [2, -1] })).toBe("This is the lowest point of the curve.");
    expect(vertexMeaning(flipped, { kind: "vertex", at: [2, 1] })).toBe("This is the highest point of the curve.");
    expect(vertexMeaning(parabola, { kind: "vertex", at: [2, -1] }, {}, "ur")).toMatch(/نچلا/);
  });
  it("says nothing for other points or a point off the curve", () => {
    expect(vertexMeaning(parabola, { kind: "root", at: [1, 0] })).toBe("");
    expect(vertexMeaning(parabola, { kind: "vertex", at: [2, 5] })).toBe("");
  });
});
