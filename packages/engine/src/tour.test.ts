import { describe, expect, it } from "vitest";
import { buildTour, speakable } from "./tour";
import { docFromEquations } from "./equation";
import { presetById } from "./presets";

describe("buildTour", () => {
  it("opens with the title and summary and ends with a closing step", () => {
    const doc = presetById("fixture-parabola")!.doc;
    const tour = buildTour(doc);
    expect(tour[0]!.text).toContain(speakable(doc.meta.title));
    expect(tour[0]!.text).toContain(doc.narration!.summary);
    expect(tour[tour.length - 1]!.text).toMatch(/^End of the tour/);
  });

  it("speaks every landmark once and tags it with its place", () => {
    const r = docFromEquations({ equations: ["x^2 - 4x + 3"], xRange: [-2, 6] });
    if (!r.ok) throw new Error(r.error);
    const tour = buildTour(r.doc);
    const placed = tour.filter((s) => s.at);
    expect(placed).toHaveLength(r.doc.landmarks.length);
    expect(new Set(placed.map((s) => s.text)).size).toBe(placed.length);
    const vertex = r.doc.landmarks.find((l) => l.kind === "vertex")!;
    expect(placed.some((s) => s.at![0] === vertex.at[0] && s.at![1] === vertex.at[1])).toBe(true);
  });

  it("replaces the title when asked and caps the length", () => {
    const doc = presetById("fixture-parabola")!.doc;
    const tour = buildTour(doc, { title: "Your graph", maxSteps: 3 });
    expect(tour[0]!.text.startsWith("Your graph.")).toBe(true);
    expect(tour).toHaveLength(3);
    expect(tour.every((s) => s.text.length <= 300)).toBe(true);
  });
});

describe("speakable", () => {
  it("reads print math the way a narrator says it", () => {
    expect(speakable("Parabola y = x^2 - 4x + 3")).toBe("Parabola y equals x squared minus 4 x plus 3");
    expect(speakable("y = sin(x) and x^3")).toBe("y equals sine of x and x cubed");
    expect(speakable("Vertex at (2, -1)")).toBe("Vertex at (2, minus 1)");
    expect(speakable("2^n * x")).toBe("2 to the power n times x");
    expect(speakable("x^(n+1)")).toBe("x to the power n+1");
    expect(speakable("60 km/h and/or 5 m/s")).toBe("60 km per h and/or 5 m per s");
    expect(speakable("1/x and (x + 1)/2")).toBe("1 over x and (x plus 1) over 2");
    expect(speakable("x^2/4 - y^2/9 = 1")).toBe("x squared over 4 minus y squared over 9 equals 1");
  });
  it("leaves plain sentences alone", () => {
    expect(speakable("The curve comes down from the upper left.")).toBe("The curve comes down from the upper left.");
    expect(speakable("a well-known x-axis")).toBe("a well-known x-axis");
  });
});
