import { assertTactileDoc, TACTILE_SCHEMA_ID, type TactileDoc, type TactileDocInput, type Vec2 } from "@unseen/tactile-schema";
import { fixtures } from "@unseen/tactile-schema/fixtures";
import { deriveFunctionLandmarks, joinPoints } from "./analysis";
import { circuitLandmarks, solveCircuit } from "./circuit";
import { docFromEquations } from "./equation";
import { docFromBarChart, docFromTree, polygonLandmarks } from "./shapes";
import { docFromFlowchart } from "./flowchart";
import { docFromContours, docFromLayers, docFromMolecule } from "./science";

/**
 * Verified example library: real diagrams for seven STEM categories (F18, F19).
 * Every landmark is computed by the engine (math, circuit solver, geometry), so the presets are
 * exactly right and double as regression tests.
 */

export type PresetCategory = "functions" | "circuits" | "geometry" | "statistics" | "motion" | "cs" | "calculus" | "science";

export const PRESET_CATEGORIES: { id: PresetCategory; title: string }[] = [
  { id: "functions", title: "Math functions" },
  { id: "circuits", title: "Physics circuits" },
  { id: "geometry", title: "Geometry" },
  { id: "statistics", title: "Statistics and charts" },
  { id: "motion", title: "Physics motion and waves" },
  { id: "cs", title: "Computer science trees, graphs and flowcharts" },
  { id: "calculus", title: "Calculus and tangents" },
  { id: "science", title: "Chemistry, biology and maps" },
];

export interface Preset {
  category: PresetCategory;
  doc: TactileDoc;
}

const verified = { source: { kind: "template" as const }, confidence: "high" as const, verification: { status: "teacher_verified" as const } };

/** Add computed function landmarks to a document whose curves are functions. */
function withFunctionLandmarks(input: TactileDocInput): TactileDoc {
  const doc = assertTactileDoc(input);
  return assertTactileDoc({ ...input, landmarks: joinPoints(doc.landmarks, deriveFunctionLandmarks(doc)) });
}

function withCircuitLandmarks(input: TactileDocInput): TactileDoc {
  const doc = assertTactileDoc(input);
  const solution = solveCircuit(doc);
  if (!solution.ok) throw new Error(`preset ${doc.id}: ${solution.reason}`);
  return assertTactileDoc({ ...input, landmarks: circuitLandmarks(doc, solution) });
}

function cubic(): TactileDoc {
  const r = docFromEquations({ equations: ["x^3 - 3x"], xRange: [-3, 3], yRange: [-5, 5], id: "preset-cubic", title: "Cubic y = x^3 - 3x" });
  if (!r.ok) throw new Error(r.error);
  return assertTactileDoc({ ...r.doc, meta: { ...r.doc.meta, ...verified } });
}

const seriesCircuit: TactileDocInput = {
  schema: TACTILE_SCHEMA_ID,
  id: "preset-series-circuit",
  meta: { title: "Two resistors in series (a voltage divider)", subject: "physics.circuits", locale: "en", ...verified },
  space: { dimensions: 2, x: { min: -1, max: 9, label: "x" }, y: { min: -1, max: 5, label: "y" } },
  elements: [
    { id: "nA", type: "node", at: [0, 0], label: "bottom left" },
    { id: "nB", type: "node", at: [0, 4], label: "top left" },
    { id: "nC", type: "node", at: [8, 4], label: "top right" },
    { id: "nD", type: "node", at: [8, 0], label: "bottom right" },
    { id: "bat", type: "edge", from: "nA", to: "nB", component: "battery", value: "12 V", label: "12 volt battery" },
    { id: "r1", type: "edge", from: "nB", to: "nC", component: "resistor", value: "200 ohm", label: "R1" },
    { id: "r2", type: "edge", from: "nC", to: "nD", component: "resistor", value: "100 ohm", label: "R2" },
    { id: "w1", type: "edge", from: "nD", to: "nA", component: "wire" },
  ],
  narration: { summary: "A 12 volt battery drives R1, 200 ohms, then R2, 100 ohms, one after the other. The same current flows through both.", tour: [] },
};

const rightTriangle = (): TactileDoc => {
  const points: [number, number][] = [
    [0, 0],
    [4, 0],
    [0, 3],
  ];
  const { landmarks, measures } = polygonLandmarks("tri", points);
  return assertTactileDoc({
    schema: TACTILE_SCHEMA_ID,
    id: "preset-right-triangle",
    meta: { title: "Right triangle with sides 3, 4 and 5", subject: "math.geometry", locale: "en", ...verified },
    space: { dimensions: 2, x: { min: -1, max: 5, label: "x" }, y: { min: -1, max: 4, label: "y" }, grid: { major: 1 } },
    elements: [{ id: "tri", type: "polygon", points, label: "triangle ABC" }],
    landmarks,
    narration: { summary: `A ${measures.kind}. Its sides are 4, 5 and 3, its area is ${measures.area} and its perimeter is ${measures.perimeter}. The right angle is at corner A.`, tour: [] },
  });
};

const rhombus = (): TactileDoc => {
  const points: [number, number][] = [
    [0, 0],
    [3, 0],
    [4.8, 2.4],
    [1.8, 2.4],
  ];
  const { landmarks, measures } = polygonLandmarks("quad", points);
  return assertTactileDoc({
    schema: TACTILE_SCHEMA_ID,
    id: "preset-rhombus",
    meta: { title: "Rhombus with all sides 3", subject: "math.geometry", locale: "en", ...verified },
    space: { dimensions: 2, x: { min: -1, max: 6, label: "x" }, y: { min: -1, max: 3.5, label: "y" }, grid: { major: 1 } },
    elements: [{ id: "quad", type: "polygon", points, label: "rhombus ABCD" }],
    landmarks,
    narration: { summary: `A ${measures.kind}. All four sides are 3. Opposite angles are equal. Its area is ${measures.area}.`, tour: [] },
  });
};

const projectile: TactileDocInput = {
  schema: TACTILE_SCHEMA_ID,
  id: "preset-projectile",
  meta: { title: "Projectile motion: a ball thrown at an angle", subject: "physics.motion", locale: "en", ...verified },
  space: { dimensions: 2, x: { min: 0, max: 25, label: "distance", unit: "m" }, y: { min: -1, max: 12, label: "height", unit: "m" }, grid: { major: 5 } },
  params: [
    { id: "v", label: "launch speed in metres per second", value: 15, min: 5, max: 15, step: 1 },
    { id: "t", label: "launch angle in degrees", value: 45, min: 15, max: 75, step: 5 },
  ],
  elements: [{ id: "path", type: "function", expr: "x*tan(t*pi/180) - 9.8*x^2/(2*v^2*cos(t*pi/180)^2)", domain: [0, 25], label: "flight path", sound: "triangle" }],
  narration: { summary: "The path of a ball thrown at 15 metres per second and 45 degrees. It rises to its highest point, then falls back to the ground. Change speed and angle to hear the path change.", tour: [] },
};

const wave: TactileDocInput = {
  schema: TACTILE_SCHEMA_ID,
  id: "preset-wave",
  meta: { title: "A wave: amplitude and wavelength", subject: "physics.waves", locale: "en", ...verified },
  space: { dimensions: 2, x: { min: 0, max: 12, label: "position", unit: "m" }, y: { min: -5, max: 5, label: "displacement", unit: "m" }, grid: { major: 1 } },
  params: [
    { id: "amp", label: "amplitude in metres", value: 2, min: 0.5, max: 4, step: 0.5 },
    { id: "wl", label: "wavelength in metres", value: 4, min: 2, max: 8, step: 1 },
  ],
  elements: [{ id: "w", type: "function", expr: "amp*sin(2*pi*x/wl)", label: "wave", sound: "sine" }],
  narration: { summary: "A wave with amplitude 2 metres and wavelength 4 metres. Crests are peaks, troughs are valleys. Change the sliders to stretch or squash the wave.", tour: [] },
};

const tangent: TactileDocInput = {
  schema: TACTILE_SCHEMA_ID,
  id: "preset-tangent",
  meta: { title: "Tangent line to y = x^2", subject: "math.calculus", locale: "en", ...verified },
  space: { dimensions: 2, x: { min: -3, max: 3, label: "x" }, y: { min: -3, max: 9, label: "y" }, grid: { major: 1 } },
  params: [{ id: "a", label: "point of contact a", value: 1, min: -2, max: 2, step: 0.5 }],
  elements: [
    { id: "f", type: "function", expr: "x^2", label: "the curve y equals x squared", sound: "sine" },
    { id: "tl", type: "function", expr: "2*a*x - a^2", label: "the tangent line with slope 2a", sound: "triangle" },
  ],
  narration: { summary: "The curve y equals x squared and its tangent line at x equals 1. The line touches the curve at one point, where both have slope 2. Move a to slide the point of contact.", tour: [] },
};

const sorting = () =>
  docFromBarChart({
    id: "preset-rainfall",
    title: "Monthly rainfall in millimetres",
    categories: ["January", "February", "March", "April", "May", "June"],
    values: [18, 25, 41, 35, 22, 64],
    unit: "millimetres",
    valueLabel: "rainfall",
  });

const bst = () =>
  docFromTree({
    id: "preset-bst",
    title: "Binary search tree",
    subject: "cs.trees",
    root: {
      label: "8",
      children: [
        { label: "3", children: [{ label: "1" }, { label: "6", children: [{ label: "4" }, { label: "7" }] }] },
        { label: "10", children: [{ label: "14", children: [{ label: "13" }] }] },
      ],
    },
  });

/** A flowchart with a decision and a loop (F19): count down from n to 0, saying each number. */
const countdown = () =>
  docFromFlowchart({
    id: "preset-flowchart-countdown",
    title: "Flowchart: count down",
    steps: [
      { id: "start", kind: "start" },
      { id: "read", kind: "io", text: "read n" },
      { id: "check", kind: "decision", text: "is n greater than 0?" },
      { id: "say", kind: "io", text: "say n" },
      { id: "less", kind: "process", text: "n = n - 1" },
      { id: "done", kind: "io", text: "say lift off" },
      { id: "end", kind: "end" },
    ],
    links: [
      { from: "start", to: "read" },
      { from: "read", to: "check" },
      { from: "check", to: "say", label: "yes" },
      { from: "check", to: "done", label: "no" },
      { from: "say", to: "less" },
      { from: "less", to: "check", label: "loop back" },
      { from: "done", to: "end" },
    ],
  });

/** A weighted road map (F19): an undirected graph for shortest paths and traversal. */
const roads = (): TactileDoc => {
  const towns: [string, string, Vec2][] = [
    ["a", "Town A", [0, 2]],
    ["b", "Town B", [2, 4]],
    ["c", "Town C", [2, 0]],
    ["d", "Town D", [5, 3]],
    ["e", "Town E", [6, 0]],
  ];
  const roadList: [string, string, number][] = [
    ["a", "b", 4],
    ["a", "c", 2],
    ["b", "c", 1],
    ["b", "d", 5],
    ["c", "d", 8],
    ["c", "e", 10],
    ["d", "e", 2],
  ];
  return assertTactileDoc({
    schema: TACTILE_SCHEMA_ID,
    id: "preset-road-graph",
    meta: { title: "Graph: roads between five towns", subject: "cs.graphs", locale: "en", source: { kind: "template" }, confidence: "high", verification: { status: "teacher_verified" } },
    space: { dimensions: 2, x: { min: -1, max: 7, label: "east" }, y: { min: -1, max: 5, label: "north" } },
    elements: [
      ...towns.map(([id, label, at]) => ({ id, type: "node" as const, at, label })),
      ...roadList.map(([from, to, km]) => ({ id: `${from}${to}`, type: "edge" as const, from, to, value: `${km} km` })),
    ],
    landmarks: towns.map(([id, label, at]) => ({ id: `${id}-lm`, kind: "node" as const, at, on: [id], say: label })),
    narration: {
      summary: "Five towns joined by seven two way roads, each with its length. The shortest way from A to E is A, C, B, D, E: 10 kilometres.",
      tour: [],
    },
  });
};

/** Water: a bent molecule (F31). */
const water = () =>
  docFromMolecule({
    id: "preset-water",
    title: "Water molecule",
    atoms: [
      { id: "o", element: "O", at: [2, 1.5] },
      { id: "h1", element: "H", at: [0.5, 0] },
      { id: "h2", element: "H", at: [3.5, 0] },
    ],
    bonds: [
      { a: "o", b: "h1" },
      { a: "o", b: "h2" },
    ],
  });

/** The Earth's layers (F31). Thickness follows the real depths roughly, crust made visible. */
const earth = () =>
  docFromLayers({
    id: "preset-earth-layers",
    title: "Layers of the Earth",
    subject: "geography.earth",
    layers: [
      { name: "Crust", note: "solid rock, 5 to 70 kilometres thick", thickness: 0.6 },
      { name: "Mantle", note: "hot rock that flows slowly, to 2900 kilometres down", thickness: 3 },
      { name: "Outer core", note: "liquid iron and nickel", thickness: 2 },
      { name: "Inner core", note: "solid iron and nickel, about 5400 degrees", thickness: 1.4 },
    ],
  });

/** A hill as a contour map (F31). */
const hill = () => docFromContours({ id: "preset-contour-hill", title: "Contour map: two hills", expr: "400*exp(-((x+1.5)^2+y^2)/1.2) + 300*exp(-((x-1.5)^2+y^2)/1.2)", x: [-4, 4], y: [-2.5, 2.5], levels: [100, 200, 300] });

/** Id, category and how to build it. Building one takes milliseconds, so each waits until it is asked for. */
const PRESETS: [id: string, category: PresetCategory, build: () => TactileDoc][] = [
  ["fixture-parabola", "functions", () => assertTactileDoc(fixtures.parabola)],
  ["fixture-sine-cosine", "functions", () => assertTactileDoc(fixtures.sineCosine)],
  ["preset-cubic", "functions", () => cubic()],
  ["fixture-parallel-resistors", "circuits", () => withCircuitLandmarks(fixtures.parallelResistors)],
  ["preset-series-circuit", "circuits", () => withCircuitLandmarks(seriesCircuit)],
  ["preset-right-triangle", "geometry", () => rightTriangle()],
  ["preset-rhombus", "geometry", () => rhombus()],
  ["preset-rainfall", "statistics", () => sorting()],
  ["preset-projectile", "motion", () => withFunctionLandmarks(projectile)],
  ["preset-wave", "motion", () => withFunctionLandmarks(wave)],
  ["preset-bst", "cs", () => bst()],
  ["preset-flowchart-countdown", "cs", () => countdown()],
  ["preset-road-graph", "cs", () => roads()],
  ["preset-tangent", "calculus", () => withFunctionLandmarks(tangent)],
  ["preset-water", "science", () => water()],
  ["preset-earth-layers", "science", () => earth()],
  ["preset-contour-hill", "science", () => hill()],
];
const built = new Map<string, Preset>();

export function presetById(id: string): Preset | undefined {
  const entry = PRESETS.find((p) => p[0] === id);
  if (entry && !built.has(id)) built.set(id, { category: entry[1], doc: entry[2]() });
  return built.get(id);
}

/** All presets, each built once. */
export const presets = (): Preset[] => PRESETS.map(([id]) => presetById(id)!);
