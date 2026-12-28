import { TOPICS } from "@unseen/curriculum";
import { presets } from "@unseen/engine";
import { TACTILE_SCHEMA_ID, type TactileDocInput } from "@unseen/tactile-schema";
import { describe, expect, it } from "vitest";
import { compileScene, gateScene, itemsOn } from "./index";

const graph = (elements: TactileDocInput["elements"], extra: Partial<TactileDocInput> = {}): TactileDocInput => ({
  schema: TACTILE_SCHEMA_ID,
  id: "t",
  meta: { title: "Test", subject: "math.functions" },
  space: { dimensions: 2, x: { min: -5, max: 5 }, y: { min: -5, max: 5 }, grid: { major: 1 } },
  elements,
  ...extra,
});

const passed = (input: unknown) => {
  const r = gateScene(input);
  if (!r.ok) throw new Error(r.issues.map((i) => i.message).join("; "));
  return r;
};

describe("scene graph v2 (Unseen 2.0, 1.1)", () => {
  it("every verified example and every curriculum diagram passes the gate unchanged", () => {
    for (const p of presets()) expect(gateScene(p.doc).ok, p.doc.id).toBe(true);
    for (const t of TOPICS) expect(gateScene(t.doc).ok, t.id).toBe(true);
  });

  it("puts the shape on layer 1, the axes and key points on layer 2, labels and the grid on layer 3", () => {
    const { scene } = passed(
      graph([
        { id: "f", type: "function", expr: "x^2 - 4" },
        { id: "p", type: "point", at: [0, -4], label: "vertex" },
        { id: "t", type: "label", at: [2, 3], text: "y = x^2 - 4" },
      ]),
    );
    const layerOf = (id: string) => scene.items.find((i) => i.id === id)!.layer;
    expect([layerOf("f"), layerOf("axis-x"), layerOf("p"), layerOf("t"), layerOf("grid")]).toEqual([1, 2, 2, 3, 3]);
    expect(itemsOn(scene, 1).map((i) => i.id)).toEqual(["f"]);
    expect(scene.layers[2]).toEqual(expect.arrayContaining(["f", "axis-x", "axis-y", "p"]));
    expect(scene.layers[2]).not.toContain("t");
    expect(scene.layers[3].length).toBe(scene.items.length);
    // The computed roots are key points on layer 2 as well.
    expect(scene.keyPoints.filter((k) => k.kind === "root").map((k) => k.at[0]).sort()).toEqual([-2, 2]);
  });

  it("keeps what a person set: layer, line style and caption", () => {
    const { scene } = passed(
      graph([
        { id: "f", type: "function", expr: "x" },
        { id: "g", type: "function", expr: "-x", layer: 3, lineStyle: "dashed", brailleCaption: "y = -x" },
      ]),
    );
    const g = scene.items.find((i) => i.id === "g")!;
    expect(g).toMatchObject({ layer: 3, lineStyle: "dashed", brailleCaption: "y = -x", authored: true });
    expect(scene.items.find((i) => i.id === "f")).toMatchObject({ layer: 1, lineStyle: "solid", authored: false });
  });

  it("refuses a diagram whose layer 1 is empty", () => {
    const r = gateScene(graph([{ id: "f", type: "function", expr: "x", layer: 2 }]));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0]).toMatchObject({ stage: "scene" });
  });

  it("refuses an invalid document and a document the engine finds wrong, before any scene", () => {
    const bad = gateScene({ schema: TACTILE_SCHEMA_ID });
    expect(bad.ok === false && bad.issues[0]!.stage).toBe("schema");
    const wrong = gateScene(graph([{ id: "f", type: "function", expr: "x +* 2" }]));
    expect(wrong.ok === false && wrong.issues[0]!.stage).toBe("verify");
  });

  it("finds where a curve is not defined, where it jumps and a single missing point", () => {
    const { scene } = passed(
      graph([
        { id: "r", type: "function", expr: "sqrt(x)" },
        { id: "h", type: "function", expr: "1/x" },
        { id: "q", type: "function", expr: "(x^2 - 1)/(x - 1)" },
      ]),
    );
    const root = scene.gaps.filter((g) => g.elementId === "r");
    expect(root).toHaveLength(1);
    expect(root[0]).toMatchObject({ kind: "undefined", from: -5 });
    expect(root[0]!.to).toBeCloseTo(0, 1);
    const pole = scene.gaps.filter((g) => g.elementId === "h");
    expect(pole.some((g) => g.kind === "undefined" && g.from < 0 && g.to > 0)).toBe(true);
    expect(scene.holes).toEqual([{ elementId: "q", at: [1, 2] }]);
  });

  it("says when a curve leaves the view", () => {
    const { scene } = passed(graph([{ id: "c", type: "function", expr: "x^3" }]));
    expect(scene.gaps.filter((g) => g.kind === "off_view")).toHaveLength(2);
  });

  it("refuses an author's Braille caption that UEB cannot write, and only warns about a label in another script", () => {
    const urdu = gateScene(graph([{ id: "f", type: "function", expr: "x", brailleCaption: "سیدھی لکیر" }]));
    expect(urdu.ok).toBe(false);
    const label = passed(graph([{ id: "f", type: "function", expr: "x", label: "سیدھی لکیر" }]));
    expect(label.warnings.some((w) => w.elementId === "f")).toBe(true);
  });

  it("gives the same scene every time", () => {
    const doc = presets()[0]!.doc;
    expect(compileScene(doc)).toEqual(compileScene(doc));
  });
});
