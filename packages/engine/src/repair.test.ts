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
    expect(extractValue("R1 = 1,000 \u03A9", "resistor")).toBe("1000 ohm");
    expect(extractValue("R3 4k7", "resistor")).toBe("4.7 kohm");
    expect(extractValue("R4 (330R)", "resistor")).toBe("330 ohm");
    expect(extractValue("10k", "resistor")).toBe("10 kohm");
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

  it("drops a wire drawn across a part's own two ends, so the part is not shorted", () => {
    // Golden set c-kilohm: Qwen read each lead as a wire between the same nodes as the part.
    const doc = base([
      { id: "a", type: "node", at: [0, 0] },
      { id: "b", type: "node", at: [0, 6] },
      { id: "c", type: "node", at: [6, 6] },
      { id: "d", type: "node", at: [6, 0] },
      { id: "lead1", type: "edge", from: "a", to: "b", component: "wire" },
      { id: "lead2", type: "edge", from: "c", to: "b", component: "wire" },
      { id: "bat", type: "edge", from: "a", to: "b", component: "battery", value: "5 V" },
      { id: "r1", type: "edge", from: "b", to: "c", component: "resistor", value: "1 kohm" },
      { id: "r2", type: "edge", from: "c", to: "d", component: "resistor", value: "4.7 kohm" },
      { id: "w", type: "edge", from: "d", to: "a", component: "wire" },
    ]);
    const r = repairTactileDoc(doc);
    expect(ids(r.doc)).not.toContain("lead1");
    expect(ids(r.doc)).not.toContain("lead2");
    expect(actionIds(r)).toContain("repair.wires_dropped");
    const sol = solveCircuit(r.doc);
    expect(sol.ok && sol.supplyAmps).toBeCloseTo(5 / 5700, 9);
  });
});

describe("repairTactileDoc: traced curves", () => {
  const traced = (points: [number, number][], over: Record<string, unknown> = {}, space = { x: { min: -5, max: 5 }, y: { min: -5, max: 5 } }) =>
    base([{ id: "c", type: "curve", points, ...over }], { space: { dimensions: 2, ...space } });
  const curve = (doc: TactileDoc) => doc.elements.find((e) => e.id === "c") as { type: string; points: [number, number][]; closed: boolean };
  /** A shape no simple family fits, traced much finer than 1.5 percent of the plot. */
  const fine = Array.from({ length: 300 }, (_, i): [number, number] => [-4 + (8 * i) / 299, 2 * Math.sin((i / 299) ** 2 * 9) + Math.cos(i / 40)]);

  it("keeps every point of a finely traced curve and of a round region", () => {
    const r = repairTactileDoc(traced(fine));
    expect(r.actions).toEqual([]);
    expect(curve(r.doc).points).toEqual(fine);
    const circle = Array.from({ length: 200 }, (_, i): [number, number] => [Math.cos((i * Math.PI) / 100), Math.sin((i * Math.PI) / 100)]);
    const round = repairTactileDoc(traced(circle, { type: "region" }));
    expect(round.actions).toEqual([]);
    expect(curve(round.doc).points).toEqual(circle);
  });

  it("drops only points that repeat the one before", () => {
    const r = repairTactileDoc(traced([...fine.slice(0, 100), fine[99]!, ...fine.slice(100)]));
    expect(actionIds(r)).toEqual(["repair.duplicate_points"]);
    expect(curve(r.doc).points).toEqual(fine);
  });

  it("closes a loop, not a graph that ends at the height where it began", () => {
    const wave = Array.from({ length: 7 }, (_, i): [number, number] => [2 * i, [450, 800, 700, 100, 200, 640, 450][i]!]);
    const graph = repairTactileDoc(traced(wave, {}, { x: { min: 0, max: 25 }, y: { min: 0, max: 900 } }));
    expect(curve(graph.doc).closed).toBe(false);
    const loop = repairTactileDoc(traced([[0, 0], [3, 0], [3, 3], [0, 3], [0.05, 0.05]]));
    expect(curve(loop.doc)).toMatchObject({ closed: true, points: [[0, 0], [3, 0], [3, 3], [0, 3]] });
  });

  it("keeps the sound and the height of a curve it makes exact", () => {
    const line = Array.from({ length: 21 }, (_, i): [number, number] => [i / 4 - 2, (i / 4 - 2) / 2 + 1]);
    const r = repairTactileDoc(traced(line, { label: "the ramp", sound: "square", relief: { heightMm: 2 } }));
    expect(r.doc.elements[0]).toEqual({ id: "c", type: "function", expr: "0.5*x + 1", domain: [-2, 3], label: "the ramp", sound: "square", relief: { heightMm: 2 } });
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

  it("joins separate sides into one shape named by its corner dots", () => {
    // Golden set g-trapezoid and g-right-triangle: sides as segments, corners as labelled points.
    const doc = base(
      [
        { id: "A", type: "point", at: [0, 0], label: "Vertex A" },
        { id: "B", type: "point", at: [4, 0], label: "Vertex B" },
        { id: "C", type: "point", at: [0, 3.05], label: "Vertex C" },
        { id: "AB", type: "segment", from: [0, 0], to: [4, 0], label: "Side AB = 4 cm" },
        { id: "AC", type: "segment", from: [0, 0], to: [0, 3.05] },
        { id: "BC", type: "segment", from: [0, 3.05], to: [4, 0] },
        { id: "axis", type: "segment", from: [0, 8], to: [5, 8], arrow: true },
      ],
      { meta: { title: "g", subject: "math.geometry" } },
    );
    const r = repairTactileDoc(doc);
    expect(actionIds(r)).toContain("repair.outline");
    expect(ids(r.doc)).toEqual(["axis", "outline"]);
    const outline = r.doc.elements.find((e) => e.id === "outline") as { points: [number, number][] };
    expect(measurePolygon(outline.points).kind).toContain("right triangle");
    expect(r.doc.landmarks.map((l) => (l.say ?? "").split(",")[0]).sort()).toEqual(["Corner A", "Corner B", "Corner C"]);
  });

  it("leaves an open path of segments alone", () => {
    const doc = base(
      [
        { id: "s1", type: "segment", from: [0, 0], to: [4, 0] },
        { id: "s2", type: "segment", from: [4, 0], to: [4, 3] },
        { id: "s3", type: "segment", from: [4, 3], to: [8, 3] },
      ],
      { meta: { title: "g", subject: "math.geometry" } },
    );
    expect(repairTactileDoc(doc).actions).toEqual([]);
  });

  it("uses a written shape name to snap from further away, and only what the name promises", () => {
    // Golden set g-equilateral: the base read right, the apex far too low (angles 47, 47, 85).
    const eq = repairTactileDoc(base([{ id: "p", type: "polygon", points: [[-2.5, -1], [2.5, -1], [0, 1.732]], label: "Equilateral triangle" }], { space: { dimensions: 2, x: { min: -3, max: 3 }, y: { min: -2, max: 4 } } }));
    expect(measurePolygon(poly(eq.doc)).kind).toContain("equilateral");
    expect(actionIds(eq)).toContain("repair.named");
    // "Rectangle" makes corners right but never makes a 6 by 4 rectangle a square.
    expect(measurePolygon(poly(repairTactileDoc(geo([[0, 0], [6, 0], [6.6, 4], [0.6, 4]])).doc)).kind).not.toBe("rectangle");
    const named = repairTactileDoc({ ...geo([[0, 0], [6, 0], [6.6, 4], [0.6, 4]]), meta: { ...geo([[0, 0], [6, 0], [6.6, 4], [0.6, 4]]).meta, title: "Rectangle PQRS" } });
    expect(measurePolygon(poly(named.doc)).kind).toBe("rectangle");
    // A tilted square stays tilted: a name never straightens a shape toward the axes.
    const tilted = repairTactileDoc({ ...geo([[1, 0], [5, 1], [4, 5.3], [0, 4]]), meta: { ...geo([[1, 0], [5, 1], [4, 5.3], [0, 4]]).meta, title: "Square KLMN" } });
    const sq = poly(tilted.doc);
    expect(measurePolygon(sq).kind).toBe("square");
    expect(Math.abs(sq[1]![1] - sq[0]![1])).toBeGreaterThan(0.5);
    // No name, no loose snapping.
    expect(measurePolygon(poly(repairTactileDoc(geo([[-2.5, -1], [2.5, -1], [0, 1.732]])).doc)).kind).not.toContain("equilateral");
  });

  it("compares a corner with the last one it kept", () => {
    // A corner read as a run of dots, each close to the one before.
    const r = repairTactileDoc(geo([[0, 0], [0.1, 0], [0.2, 0], [0.3, 0], [6, 0], [6, 4], [0, 4]]));
    expect(poly(r.doc)).toHaveLength(5);
    const doubled = repairTactileDoc(geo([[0, 0], [0.05, 0], [6, 0], [6, 0.05], [6, 4], [0, 4]]));
    expect(poly(doubled.doc)).toEqual([[0, 0], [6, 0], [6, 4], [0, 4]]);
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
