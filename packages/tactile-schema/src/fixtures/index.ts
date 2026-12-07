import type { TactileDocInput } from "../schema";

/**
 * Hand-verified reference documents. They power the Blindfold Challenge, tests and demos.
 * Every landmark here is checked against the math in the tests.
 */

/** y = x^2 - 4x + 3: vertex (2, -1), roots 1 and 3, y-intercept 3. */
export const parabola: TactileDocInput = {
  schema: "unseen.tactile/v1",
  id: "fixture-parabola",
  meta: {
    title: "Parabola y = x^2 - 4x + 3",
    subject: "math.functions",
    locale: "en",
    source: { kind: "template" },
    confidence: "high",
    verification: { status: "teacher_verified" },
  },
  space: {
    dimensions: 2,
    x: { min: -2, max: 6, label: "x" },
    y: { min: -2, max: 8, label: "y" },
    grid: { major: 1, minor: 0.5 },
  },
  elements: [
    { id: "f1", type: "function", expr: "a*x^2 + b*x + c", label: "parabola", sound: "sine" },
    { id: "eq", type: "label", at: [3.5, 7], text: "y = x squared minus 4x plus 3", math: "y = x^2 - 4x + 3" },
  ],
  landmarks: [
    { id: "vertex", kind: "vertex", at: [2, -1], on: ["f1"], say: "Vertex at 2, minus 1" },
    { id: "root1", kind: "root", at: [1, 0], on: ["f1"], say: "Root at x equals 1" },
    { id: "root2", kind: "root", at: [3, 0], on: ["f1"], say: "Root at x equals 3" },
    { id: "yint", kind: "intercept", at: [0, 3], on: ["f1"], say: "Crosses the y axis at 3" },
  ],
  params: [
    { id: "a", label: "coefficient a", value: 1, min: -5, max: 5, step: 0.1 },
    { id: "b", label: "coefficient b", value: -4, min: -10, max: 10, step: 0.1 },
    { id: "c", label: "coefficient c", value: 3, min: -10, max: 10, step: 0.1 },
  ],
  narration: {
    summary: "A parabola that opens upward, with its lowest point at 2, minus 1.",
    tour: [
      "The curve comes down from the upper left.",
      "It crosses the x axis at 1.",
      "It reaches its lowest point, the vertex, at 2, minus 1.",
      "It rises again and crosses the x axis at 3.",
    ],
  },
};

const PI = Math.PI;
const R2 = Math.SQRT1_2;

/** y = sin x and y = cos x on [0, 2pi]: they meet at pi/4 and 5pi/4. */
export const sineCosine: TactileDocInput = {
  schema: "unseen.tactile/v1",
  id: "fixture-sine-cosine",
  meta: {
    title: "Sine and cosine intersections",
    subject: "math.functions",
    locale: "en",
    source: { kind: "template" },
    confidence: "high",
    verification: { status: "teacher_verified" },
  },
  space: {
    dimensions: 2,
    x: { min: 0, max: 2 * PI, label: "x" },
    y: { min: -1.5, max: 1.5, label: "y" },
    grid: { major: PI / 2 },
  },
  elements: [
    { id: "sin", type: "function", expr: "sin(x)", label: "sine", sound: "sine" },
    { id: "cos", type: "function", expr: "cos(x)", label: "cosine", sound: "triangle" },
  ],
  landmarks: [
    { id: "x1", kind: "intersection", at: [PI / 4, R2], on: ["sin", "cos"], say: "Sine meets cosine at pi over 4" },
    {
      id: "x2",
      kind: "intersection",
      at: [(5 * PI) / 4, -R2],
      on: ["sin", "cos"],
      say: "Sine meets cosine at 5 pi over 4",
    },
    { id: "sinmax", kind: "max", at: [PI / 2, 1], on: ["sin"], say: "Sine peaks at 1" },
    { id: "cosmin", kind: "min", at: [PI, -1], on: ["cos"], say: "Cosine is lowest at minus 1" },
  ],
  narration: {
    summary: "Two waves. Sine starts at zero, cosine starts at one. They cross twice.",
    tour: [],
  },
};

/** 9 V battery with R1 = 100 ohm and R2 = 200 ohm in parallel. Equivalent 66.7 ohm, total current 135 mA. */
export const parallelResistors: TactileDocInput = {
  schema: "unseen.tactile/v1",
  id: "fixture-parallel-resistors",
  meta: {
    title: "Two resistors in parallel",
    subject: "physics.circuits",
    locale: "en",
    source: { kind: "template" },
    confidence: "high",
    verification: { status: "teacher_verified" },
  },
  space: {
    dimensions: 2,
    x: { min: -1, max: 9, label: "x" },
    y: { min: -1, max: 5, label: "y" },
  },
  elements: [
    { id: "nA", type: "node", at: [0, 0], label: "bottom left" },
    { id: "nB", type: "node", at: [0, 4], label: "top left" },
    { id: "nC", type: "node", at: [4, 4], label: "top middle" },
    { id: "nD", type: "node", at: [4, 0], label: "bottom middle" },
    { id: "nE", type: "node", at: [8, 4], label: "top right" },
    { id: "nF", type: "node", at: [8, 0], label: "bottom right" },
    { id: "bat", type: "edge", from: "nA", to: "nB", component: "battery", value: "9 V", label: "battery" },
    { id: "w1", type: "edge", from: "nB", to: "nC", component: "wire" },
    { id: "r1", type: "edge", from: "nC", to: "nD", component: "resistor", value: "100 ohm", label: "R1" },
    { id: "w2", type: "edge", from: "nC", to: "nE", component: "wire" },
    { id: "r2", type: "edge", from: "nE", to: "nF", component: "resistor", value: "200 ohm", label: "R2" },
    { id: "w3", type: "edge", from: "nF", to: "nD", component: "wire" },
    { id: "w4", type: "edge", from: "nD", to: "nA", component: "wire" },
  ],
  landmarks: [
    { id: "jTop", kind: "node", at: [4, 4], on: ["nC"], say: "Top junction where the current splits" },
    { id: "jBottom", kind: "node", at: [4, 0], on: ["nD"], say: "Bottom junction where the current joins" },
  ],
  narration: {
    summary: "A 9 volt battery drives two resistors side by side: R1 is 100 ohms and R2 is 200 ohms.",
    tour: [],
  },
};

export const fixtures = { parabola, sineCosine, parallelResistors } as const;
export type FixtureName = keyof typeof fixtures;
