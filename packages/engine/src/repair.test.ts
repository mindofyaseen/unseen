import { describe, expect, it } from "vitest";
import { assertTactileDoc, TACTILE_SCHEMA_ID, type TactileDoc, type TactileDocInput } from "@unseen/tactile-schema";
import { measurePolygon } from "./shapes";
import { solveCircuit } from "./circuit";
import { verifyTactileDoc } from "./verify";
import { presetById } from "./presets";
import { extractValue, repairTactileDoc } from "./repair";

const base = (elements: TactileDocInput["elements"], extra: Partial<TactileDocInput> = {}): TactileDoc =>
  assertTactileDoc({
    schema: TACTILE_SCHEMA_ID,
    id: "t",
    meta: { title: "t", subject: "physics.circuits" },
    space: { dimensions: 2, x: { min: -1, max: 9 }, y: { min: -1, max: 9 } },
    elements,
    ...extra,
  });

const ids = (doc: TactileDoc) => doc.elements.map((e) => e.id);
const actionIds = (r: { actions: { id: string }[] }) => r.actions.map((a) => a.id);

describe("extractValue", () => {
  it("reads values out of printed labels", () => {
    expect(extractValue("R1 = 100 Ω", "resistor")).toBe("100 ohm");
    expect(extractValue("4.7kΩ", "resistor")).toBe("4.7 kohm");
    expect(extractValue("9V battery", "battery")).toBe("9 V");
    expect(extractValue("9 V", "resistor")).toBeNull();
    expect(extractValue("R2", "resistor")).toBeNull();
  });
});

describe("repairTactileDoc: circuits", () => {
  // A parallel circuit read badly: the top right junction twice, a stub, values inside labels.
  const messy = base([
    { id: "a", type: "node", at: [0, 0] },
    { id: "b", type: "node", at: [0, 6] },
    { id: "c", type: "node", at: [6, 6] },
    { id: "c2", type: "node", at: [6.05, 6.02] },
    { id: "d", type: "node", at: [6, 0] },
    { id: "stub", type: "node", at: [8, 8] },
    { id: "lonely", type: "node", at: [3, 3] },
    { id: "bat", type: "edge", from: "a", to: "b", component: "battery", value: "9V" },
    { id: "w1", type: "edge", from: "b", to: "c", component: "wire" },
    { id: "r1", type: "edge", from: "c2", to: "d", component: "resistor", label: "R1 = 100 Ω" },
    { id: "r2", type: "edge", from: "b", to: "a", component: "resistor", value: "R2 = 200 Ω" },
    { id: "w2", type: "edge", from: "d", to: "a", component: "wire" },
    { id: "w3", type: "edge", from: "c", to: "stub", component: "wire" },
    { id: "w4", type: "edge", from: "a", to: "d", component: "wire" },
  ]);

  it("merges doubled junctions, drops stubs and lonely nodes, and fixes values", () => {
    expect(solveCircuit(messy).ok).toBe(false);
    const r = repairTactileDoc(messy);
    expect(actionIds(r)).toEqual(["repair.nodes_merged", "repair.wires_dropped", "repair.nodes_dropped", "repair.values"]);
    expect(ids(r.doc)).not.toContain("c2");
    expect(ids(r.doc)).not.toContain("w3");
    expect(ids(r.doc)).not.toContain("w4");
    expect(ids(r.doc)).not.toContain("stub");
    expect(ids(r.doc)).not.toContain("lonely");
    const solved = solveCircuit(r.doc);
    expect(solved.ok).toBe(true);
    if (solved.ok) expect(solved.supplyAmps).toBeCloseTo(9 / 100 + 9 / 200, 9);
    expect(verifyTactileDoc(r.doc).checks.find((c) => c.id === "circuit.isolated")).toBeUndefined();
  });

  it("leaves a clean circuit alone", () => {
    const doc = presetById("preset-series-circuit")!.doc;
    const r = repairTactileDoc(doc);
    expect(r.actions).toEqual([]);
    expect(r.doc).toEqual(doc);
  });

  it("never drops a component with an open end", () => {
    const doc = base([
      { id: "a", type: "node", at: [0, 0] },
      { id: "b", type: "node", at: [0, 6] },
      { id: "c", type: "node", at: [6, 6] },
      { id: "bat", type: "edge", from: "a", to: "b", component: "battery", value: "9 V" },
      { id: "r1", type: "edge", from: "b", to: "c", component: "resistor", value: "10 ohm" },
    ]);
    expect(ids(repairTactileDoc(doc).doc)).toEqual(ids(doc));
  });
});

describe("repairTactileDoc: geometry", () => {
  const geo = (points: [number, number][], extra: TactileDocInput["elements"] = [], grid?: number) =>
    base([{ id: "p", type: "polygon", points }, ...extra], {
      meta: { title: "g", subject: "math.geometry" },
      space: { dimensions: 2, x: { min: -1, max: 9 }, y: { min: -1, max: 9 }, ...(grid ? { grid: { major: grid } } : {}) },
    });
  const poly = (doc: TactileDoc) => (doc.elements.find((e) => e.id === "p") as { points: [number, number][] }).points;

  it("turns a slightly skewed rectangle into an exact rectangle", () => {
    const doc = geo([
      [0, 0],
      [6.02, 0.1],
      [6.1, 4],
      [-0.05, 3.95],
    ]);
    expect(measurePolygon(poly(doc)).kind).toBe("quadrilateral");
    const r = repairTactileDoc(doc);
    expect(measurePolygon(poly(r.doc)).kind).toBe("rectangle");
    expect(actionIds(r)).toContain("repair.axis");
  });

  it("makes a rotated near-square a square", () => {
    const c = Math.cos(0.5);
    const s = Math.sin(0.5);
    const pts: [number, number][] = [
      [2, 2],
      [2 + 3 * c, 2 + 3 * s],
      [2 + 3 * c - 3.04 * s, 2 + 3 * s + 3.04 * c + 0.03],
      [2 - 3 * s, 2 + 3 * c],
    ];
    expect(measurePolygon(poly(repairTactileDoc(geo(pts)).doc)).kind).toBe("square");
  });

  it("makes a tilted near-right triangle exactly right (Thales)", () => {
    const r = repairTactileDoc(geo([
      [1, 1],
      [5, 3],
      [0.2, 2.7],
    ]));
    const m = measurePolygon(poly(r.doc));
    expect(m.kind).toMatch(/right triangle/);
    expect(actionIds(r)).toContain("repair.right_angle");
  });

  it("drops a repeated closing point and names corners from the printed letters", () => {
    const doc = geo(
      [
        [0, 0],
        [4, 0],
        [0, 3],
        [0, 0],
      ],
      [
        { id: "lp", type: "label", at: [-0.4, -0.4], text: "P" },
        { id: "lq", type: "label", at: [4.4, -0.4], text: "Q" },
        { id: "lr", type: "label", at: [-0.4, 3.4], text: "R" },
      ],
    );
    const r = repairTactileDoc(doc);
    expect(poly(r.doc)).toHaveLength(3);
    expect(actionIds(r)).toEqual(expect.arrayContaining(["repair.closed", "repair.corners"]));
    const says = r.doc.landmarks.map((l) => l.say);
    expect(says[0]).toMatch(/^Corner P, angle 90 degrees\. Side PQ is 4 long/);
    expect(says.join(" ")).toContain("Corner R");
  });

  it("snaps graph paper corners onto the grid and makes near-isosceles exact", () => {
    const r = repairTactileDoc(
      geo(
        [
          [0.04, 0],
          [6, 0.03],
          [2.97, 5.02],
        ],
        [],
        1,
      ),
    );
    expect(poly(r.doc)).toEqual([
      [0, 0],
      [6, 0],
      [3, 5],
    ]);
    expect(measurePolygon(poly(r.doc)).kind).toBe("isosceles acute triangle");
  });

  it("makes a near trapezoid exact and leaves a clean preset alone", () => {
    const r = repairTactileDoc(geo([
      [0, 0],
      [8, 0],
      [6, 4],
      [2, 4.15],
    ]));
    const [a, b, c, d] = poly(r.doc) as [number, number][];
    expect((c![1] - d![1]) * (b![0] - a![0])).toBeCloseTo((c![0] - d![0]) * (b![1] - a![1]), 9);
    const tri = presetById("preset-right-triangle")!.doc;
    expect(repairTactileDoc(tri).actions).toEqual([]);
  });

  it("keeps every repaired document valid", () => {
    const doc = geo([
      [0, 0],
      [6.02, 0.1],
      [6.1, 4],
      [-0.05, 3.95],
      [0.01, 0.01],
    ]);
    expect(() => assertTactileDoc(repairTactileDoc(doc).doc)).not.toThrow();
  });
});
