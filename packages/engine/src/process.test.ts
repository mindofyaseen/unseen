import { describe, expect, it } from "vitest";
import { processTactileDoc } from "./process";
import { presetById } from "./presets";
import { curveDoc } from "./testdocs";

describe("processTactileDoc", () => {
  it("removes a guessed root that the curve does not have", () => {
    const doc = curveDoc("x^2 + 1", { landmarks: [{ id: "guess", kind: "root", at: [1, 0], on: ["f1"], say: "Root at 1." }] });
    const out = processTactileDoc(doc);
    expect(out.doc.landmarks.map((l) => l.id)).toEqual(["f1-vertex", "f1-yint"]);
    expect(out.report.confidence).toBe("medium");
    // Also when the math finds no key point at all to put in its place.
    const bare = curveDoc("x + 100", { y: [0, 200], x: [1, 9], landmarks: [{ id: "guess", kind: "root", at: [1, 0], on: ["f1"], say: "Root at 1." }] });
    expect(processTactileDoc(bare).doc.landmarks).toEqual([]);
  });

  it("keeps what the page says about a point on a curve", () => {
    const doc = curveDoc("x^2 / 4", { landmarks: [{ id: "p", kind: "custom", at: [2, 1], on: ["f1"], say: "P, 2 comma 1." }] });
    expect(processTactileDoc(doc).doc.landmarks.find((l) => l.id === "p")?.say).toBe("P, 2 comma 1.");
  });

  it("puts a named point back on the curve it belongs to", () => {
    const doc = curveDoc("x^2 / 4", {
      landmarks: [
        { id: "bottom", kind: "custom", at: [0.3, -0.2], on: ["f1"], say: "The bottom." },
        { id: "p", kind: "custom", at: [4, 4.3], on: ["f1"], say: "P." },
        { id: "note", kind: "custom", at: [4, 9], on: ["f1"], say: "A note beside the curve." },
      ],
    });
    const at = (id: string) => processTactileDoc(doc).doc.landmarks.find((l) => l.id === id)?.at;
    expect(at("bottom")).toEqual([0, 0]); // the turning point it names
    expect(at("p")).toEqual([4, 4]);
    expect(at("note")).toEqual([4, 9]);
  });

  it("puts solved voltages in the place of guessed ones", () => {
    const doc = structuredClone(presetById("preset-series-circuit")!.doc);
    const node = doc.elements.find((e) => e.type === "node")!;
    doc.landmarks = [{ id: "guess", kind: "node", at: [0, 0], on: [node.id], say: "99 volts here." }];
    const out = processTactileDoc(doc);
    expect(out.report.checks.map((c) => c.id)).toContain("circuit.solved");
    expect(out.doc.landmarks.length).toBeGreaterThan(1);
    expect(out.doc.landmarks.some((l) => l.say?.includes("99 volts"))).toBe(false);
  });

  it("can leave the reading unrepaired, to measure what repair adds", () => {
    const doc = curveDoc("x", { elements: [{ id: "p", type: "polygon", points: [[0, 0], [4, 0.05], [4.02, 3], [0, 3]] }] });
    expect(processTactileDoc(doc, { repair: false }).doc.elements).toEqual(doc.elements);
    expect(processTactileDoc(doc).doc.elements).not.toEqual(doc.elements);
  });
});
