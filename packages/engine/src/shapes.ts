import { assertTactileDoc, TACTILE_SCHEMA_ID, type Landmark, type TactileDoc, type TactileDocInput, type Vec2 } from "@unseen/tactile-schema";
import { roundTo, speakNumber } from "./analysis";
import { niceStep } from "./equation";

/**
 * Exact builders and measurements for geometry, statistics charts and CS trees (F18, F19).
 * Everything students hear is computed here, never guessed by a model.
 */

// ---------------------------------------------------------------- geometry

export interface PolygonMeasures {
  sides: number[];
  /** Interior angles in degrees, one per corner, in point order. */
  angles: number[];
  perimeter: number;
  area: number;
  kind: string;
}

/** Names in a row: A to Z, then AA, AB and so on. */
export const letterName = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : letterName(Math.floor(i / 26) - 1) + letterName(i % 26));

/** "an isosceles right triangle", "a square". */
export const withArticle = (words: string) => `${/^[aeiou]/i.test(words) ? "an" : "a"} ${words}`;

const dist = (a: Vec2, b: Vec2) => Math.hypot(b[0] - a[0], b[1] - a[1]);

export function measurePolygon(points: Vec2[]): PolygonMeasures {
  const n = points.length;
  let signed = 0;
  for (let i = 0; i < n; i++) {
    const [x1, y1] = points[i]!;
    const [x2, y2] = points[(i + 1) % n]!;
    signed += x1 * y2 - x2 * y1;
  }
  const orientation = Math.sign(signed) || 1;
  const sides = points.map((p, i) => dist(p, points[(i + 1) % n]!));
  const angles = points.map((p, i) => {
    const prev = points[(i - 1 + n) % n]!;
    const next = points[(i + 1) % n]!;
    const a1 = Math.atan2(prev[1] - p[1], prev[0] - p[0]);
    const a2 = Math.atan2(next[1] - p[1], next[0] - p[0]);
    let deg = ((a1 - a2) * 180) / Math.PI * orientation;
    deg = ((deg % 360) + 360) % 360;
    return deg;
  });
  const r = (v: number) => roundTo(v, 6);
  return {
    sides: sides.map(r),
    angles: angles.map((a) => roundTo(a, 4)),
    perimeter: r(sides.reduce((s, v) => s + v, 0)),
    area: r(Math.abs(signed) / 2),
    kind: classify(sides, angles),
  };
}

function classify(sides: number[], angles: number[]): string {
  const eq = (a: number, b: number) => Math.abs(a - b) < 1e-6 * Math.max(1, a, b);
  if (sides.length === 3) {
    const [a, b, c] = sides as [number, number, number];
    const equal = (eq(a, b) ? 1 : 0) + (eq(b, c) ? 1 : 0) + (eq(a, c) ? 1 : 0);
    const bySide = equal === 3 ? "equilateral" : equal >= 1 ? "isosceles" : "scalene";
    const right = angles.some((x) => Math.abs(x - 90) < 1e-4);
    const obtuse = angles.some((x) => x > 90 + 1e-4);
    return `${bySide} ${right ? "right" : obtuse ? "obtuse" : "acute"} triangle`;
  }
  if (sides.length === 4) {
    const allRight = angles.every((x) => Math.abs(x - 90) < 1e-4);
    const allEqual = sides.every((s) => eq(s, sides[0]!));
    if (allRight) return allEqual ? "square" : "rectangle";
    if (allEqual) return "rhombus";
    return "quadrilateral";
  }
  return `${sides.length} sided polygon`;
}

/** Corner landmarks with names and angles, plus the measures for narration. */
export function polygonLandmarks(elementId: string, points: Vec2[], names?: string[]): { landmarks: Landmark[]; measures: PolygonMeasures } {
  const measures = measurePolygon(points);
  const landmarks = points.map((p, i) => {
    const name = names?.[i] ?? letterName(i);
    const next = names?.[(i + 1) % points.length] ?? letterName((i + 1) % points.length);
    return {
      id: `${elementId}-c${i + 1}`,
      kind: "corner" as const,
      at: p,
      on: [elementId],
      say: `Corner ${name}, angle ${speakNumber(roundTo(measures.angles[i]!, 1))} degrees. Side ${name}${next} is ${speakNumber(roundTo(measures.sides[i]!, 2))} long.`,
    };
  });
  return { landmarks, measures };
}

// ---------------------------------------------------------------- bar charts

export interface BarChartInput {
  id: string;
  title: string;
  categories: string[];
  values: number[];
  /** Unit spoken after values, for example "millimetres". */
  unit?: string;
  valueLabel?: string;
  locale?: string;
}

export function docFromBarChart(input: BarChartInput): TactileDoc {
  const { categories, values } = input;
  if (categories.length === 0 || categories.length !== values.length) throw new Error("categories and values must match");
  const n = values.length;
  const max = Math.max(0, ...values);
  const min = Math.min(0, ...values);
  const pad = (max - min || 1) * 0.12;
  const unit = input.unit ? ` ${input.unit}` : "";
  const elements: TactileDocInput["elements"] = [];
  const landmarks: Landmark[] = [];
  values.forEach((v, i) => {
    const x0 = i + 0.15;
    const x1 = i + 0.85;
    elements.push({
      id: `bar${i + 1}`,
      type: "polygon",
      points: [
        [x0, 0],
        [x1, 0],
        [x1, v],
        [x0, v],
      ],
      label: `${categories[i]}: ${v}${unit}`,
    });
    elements.push({ id: `cat${i + 1}`, type: "label", at: [i + 0.5, min - pad / 2], text: categories[i]! });
    landmarks.push({ id: `top${i + 1}`, kind: "custom", at: [i + 0.5, v], on: [`bar${i + 1}`], say: `${categories[i]}, ${speakNumber(v)}${unit}` });
  });
  const iMax = values.indexOf(Math.max(...values));
  const iMin = values.indexOf(Math.min(...values));
  landmarks.push({ id: "highest", kind: "max", at: [iMax + 0.5, values[iMax]!], on: [`bar${iMax + 1}`], say: `Highest: ${categories[iMax]}, ${speakNumber(values[iMax]!)}${unit}` });
  landmarks.push({ id: "lowest", kind: "min", at: [iMin + 0.5, values[iMin]!], on: [`bar${iMin + 1}`], say: `Lowest: ${categories[iMin]}, ${speakNumber(values[iMin]!)}${unit}` });
  const total = values.reduce((s, v) => s + v, 0);
  const mean = roundTo(total / n, 2);
  return assertTactileDoc({
    schema: TACTILE_SCHEMA_ID,
    id: input.id,
    meta: { title: input.title, subject: "math.statistics", locale: input.locale ?? "en", source: { kind: "template" }, confidence: "high", verification: { status: "teacher_verified" } },
    space: { dimensions: 2, x: { min: 0, max: n, label: "category" }, y: { min: min - pad, max: max + pad, label: input.valueLabel ?? "value" }, grid: { major: niceStep(max - min || 1, 6) } },
    elements,
    landmarks,
    narration: {
      summary: `A bar chart with ${n} bars. The highest is ${categories[iMax]} at ${speakNumber(values[iMax]!)}${unit}, the lowest is ${categories[iMin]} at ${speakNumber(values[iMin]!)}${unit}. The average is ${speakNumber(mean)}${unit}.`,
      tour: categories.map((c, i) => `${c}: ${speakNumber(values[i]!)}${unit}`),
    },
  });
}

// ---------------------------------------------------------------- trees

export interface TreeNodeInput {
  label: string;
  children?: TreeNodeInput[];
}

/** Lay out a rooted tree top-down (root at the top), leaves spread evenly, and describe it. */
export function docFromTree(input: { id: string; title: string; root: TreeNodeInput; subject?: string; locale?: string }): TactileDoc {
  const elements: TactileDocInput["elements"] = [];
  const landmarks: Landmark[] = [];
  let leafX = 0;
  let maxDepth = 0;
  let count = 0;
  const leaves: string[] = [];

  const place = (node: TreeNodeInput, depth: number, parentId: string | null): number => {
    const id = `n${++count}`;
    maxDepth = Math.max(maxDepth, depth);
    const kids = node.children ?? [];
    let x: number;
    const childIds: string[] = [];
    const childXs: number[] = [];
    if (kids.length === 0) {
      x = leafX++;
      leaves.push(node.label);
    } else {
      for (const k of kids) {
        const before = count;
        childXs.push(place(k, depth + 1, id));
        childIds.push(`n${before + 1}`);
      }
      x = (childXs[0]! + childXs.at(-1)!) / 2;
    }
    elements.push({ id, type: "node", at: [x, depth === 0 ? 0 : -depth], label: node.label });
    if (parentId) elements.push({ id: `e-${parentId}-${id}`, type: "edge", from: parentId, to: id, directed: true });
    const role = parentId === null ? "Root" : kids.length === 0 ? "Leaf" : "Node";
    const childText = kids.length ? `, ${kids.length} child${kids.length === 1 ? "" : "ren"}: ${kids.map((k) => k.label).join(", ")}` : "";
    landmarks.push({ id: `${id}-lm`, kind: "node", at: [x, depth === 0 ? 0 : -depth], on: [id], say: `${role} ${node.label}, level ${depth}${childText}` });
    return x;
  };
  place(input.root, 0, null);

  const width = Math.max(1, leafX - 1);
  return assertTactileDoc({
    schema: TACTILE_SCHEMA_ID,
    id: input.id,
    meta: { title: input.title, subject: input.subject ?? "cs.trees", locale: input.locale ?? "en", source: { kind: "template" }, confidence: "high", verification: { status: "teacher_verified" } },
    space: { dimensions: 2, x: { min: -0.75, max: width + 0.75, label: "position" }, y: { min: -maxDepth - 0.75, max: 0.75, label: "level" } },
    elements,
    landmarks: landmarks.sort((a, b) => b.at[1] - a.at[1] || a.at[0] - b.at[0]),
    narration: {
      summary: `A tree with ${count} nodes and ${maxDepth + 1} levels. The root is ${input.root.label}. The leaves are ${leaves.join(", ")}.`,
      tour: [],
    },
  });
}
