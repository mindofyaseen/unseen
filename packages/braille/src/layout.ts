import type { Element, TactileDoc } from "@unseen/tactile-schema";
import { niceStep, parseExpr, tryCompileExpr, type ExprNode } from "@unseen/engine";
import { BLANK, isBraille } from "./cells";
import { formatNumber, printExpr, simplify } from "./mathcommon";
import { NEMETH_CLOSE, NEMETH_OPEN, nemeth, nemethEquation, nemethNumber } from "./nemeth";
import { ueb, uebEquation, uebMath, uebNumber } from "./ueb";

/**
 * One tactile page in millimetres (origin top left, y down). SVG, PDF and the STL relief all
 * draw from the same page, so swell paper, embossed and 3D printed copies match exactly.
 */

export type MathCode = "nemeth" | "ueb";
export type PaperId = "letter" | "a4" | "print-small" | "print-large";
export type LineStyle = "solid" | "dashed" | "dotted";
export type Role = "axis" | "tick" | "data" | "wire" | "outline" | "landmark" | "point" | "node" | "texture" | "label" | "orientation";

export type PageItem =
  | { kind: "line"; points: [number, number][]; width: number; style: LineStyle; role: Role; closed?: boolean; heightMm?: number }
  | { kind: "dot"; at: [number, number]; r: number; role: Role; hollow?: boolean }
  | { kind: "area"; points: [number, number][]; role: Role }
  | { kind: "braille"; at: [number, number]; text: string; role: Role }
  | { kind: "print"; at: [number, number]; text: string; size: number };

export interface TactilePage {
  widthMm: number;
  heightMm: number;
  title: string;
  items: PageItem[];
}

export interface LayoutOptions {
  paper?: PaperId;
  math?: MathCode;
  /** Small grey print under the Braille for sighted teachers and parents. Default true. */
  printText?: boolean;
  /** Live parameter values; missing ones fall back to the document defaults. */
  params?: Record<string, number>;
}

/** Paper sizes in millimetres, landscape (graphs are wider than tall). */
export const PAPERS: Record<PaperId, { width: number; height: number; label: string }> = {
  letter: { width: 279.4, height: 215.9, label: "US Letter (swell paper, embosser)" },
  a4: { width: 297, height: 210, label: "A4 (swell paper, embosser)" },
  "print-small": { width: 170, height: 130, label: "3D print, fits a 180 mm bed" },
  "print-large": { width: 240, height: 180, label: "3D print, fits a 250 mm bed" },
};

/**
 * Braille cell metrics (Library of Congress and BANA tactile graphics guidance):
 * dot base 1.5 mm, 2.5 mm between dots in a cell, 6.2 mm from cell to cell, 10 mm line to line.
 */
export const BRAILLE = { dotDiameter: 1.5, dotSpacing: 2.5, cellWidth: 6.2, lineHeight: 10 };

/** Line widths in mm: data lines must be clearly thicker than axes so fingers tell them apart. */
const WIDTH = { axis: 1.0, tick: 0.8, data: 1.6, wire: 1.2, outline: 1.0 };
const DASH: Record<LineStyle, [number, number] | null> = { solid: null, dashed: [6, 3], dotted: [1, 3] };
const STYLES: LineStyle[] = ["solid", "dashed", "dotted"];
const STYLE_WORDS: Record<LineStyle, string> = { solid: "solid line", dashed: "dashed line", dotted: "dotted line" };
const MARGIN = 12;

/** Circuit component letters used on the graphic, explained on the key page. */
const COMPONENT_KEY: Record<string, string> = {
  resistor: "R",
  battery: "B",
  capacitor: "C",
  inductor: "I",
  switch: "S",
  bulb: "L",
  diode: "D",
  ammeter: "A",
  voltmeter: "V",
};

export const dashPattern = (style: LineStyle) => DASH[style];

/** Width of a Braille string in mm. */
export const brailleWidth = (text: string) => Math.max(0, [...text].length - 1) * BRAILLE.cellWidth + BRAILLE.dotSpacing;

export interface KeyEntry {
  /** Key letter or tag shown on the graphic. */
  key: string;
  /** Plain print text for the teacher. */
  print: string;
  /** Braille for the key page (UEB text, with Nemeth inside indicators when the math code is Nemeth). */
  braille: string;
}

export interface TactileLayout {
  graphic: TactilePage;
  key: KeyEntry[];
  pages: TactilePage[];
  /** The plot area on the graphic page, in mm (page y runs down), so a diagram point can be placed on the page. */
  plot: { left: number; right: number; top: number; bottom: number };
}

/** Where a diagram point lands on the graphic page, in mm (page y runs down). */
export function pointOnPage(layout: TactileLayout, space: { x: { min: number; max: number }; y: { min: number; max: number } }, [x, y]: [number, number]): [number, number] {
  const { left, right, top, bottom } = layout.plot;
  return [left + ((x - space.x.min) / (space.x.max - space.x.min)) * (right - left), bottom - ((y - space.y.min) / (space.y.max - space.y.min)) * (bottom - top)];
}

/** Lay out a Tactile document as a tactile graphic page plus key pages. */
export function layoutTactile(doc: TactileDoc, options: LayoutOptions = {}): TactileLayout {
  const paper = PAPERS[options.paper ?? "letter"];
  const math = options.math ?? "nemeth";
  const printText = options.printText ?? true;
  const W = paper.width;
  const H = paper.height;
  const items: PageItem[] = [];
  const key: KeyEntry[] = [];
  const boxes: [number, number, number, number][] = [];
  const scope: Record<string, number> = Object.fromEntries(doc.params.map((p) => [p.id, options.params?.[p.id] ?? p.value]));
  const isCircuit = doc.elements.some((e) => e.type === "edge" && e.component);
  // Trees, graphs, flowcharts (F19), molecules and layers (F31) are only nodes, edges, labels and regions: their positions
  // carry no values, so they get no axes, just like circuits.
  const isStructure = isCircuit || (doc.elements.some((e) => e.type === "edge") && doc.elements.every((e) => e.type === "node" || e.type === "edge" || e.type === "label" || e.type === "region"));
  const { x: ax, y: ay } = doc.space;

  // Orientation mark: a raised triangle in the top right corner, the usual tactile convention.
  items.push({ kind: "area", role: "orientation", points: [[W - MARGIN - 8, MARGIN], [W - MARGIN, MARGIN], [W - MARGIN, MARGIN + 8]] });
  boxes.push([W - MARGIN - 9, MARGIN - 1, 10, 10]);

  // Title as the first Braille line (shortened to fit; the key page has it in full).
  const maxCells = Math.floor((W - 2 * MARGIN - 14) / BRAILLE.cellWidth);
  const titleBraille = [...ueb(doc.meta.title)].slice(0, maxCells).join("");
  placeBraille(items, boxes, titleBraille, [MARGIN, MARGIN], printText ? doc.meta.title : undefined);

  // Plot area.
  const left = MARGIN + (isStructure ? 6 : 30);
  const right = W - MARGIN - (isStructure ? 6 : 16);
  const top = MARGIN + 18;
  const bottom = H - MARGIN - (isStructure ? 6 : 20);
  const sx = (x: number) => left + ((x - ax.min) / (ax.max - ax.min)) * (right - left);
  const sy = (y: number) => bottom - ((y - ay.min) / (ay.max - ay.min)) * (bottom - top);
  const inX = (x: number) => x >= ax.min && x <= ax.max;
  const inY = (y: number) => y >= ay.min && y <= ay.max;
  const num = (v: number) => (math === "nemeth" ? nemethNumber(v) : uebNumber(v));

  if (!isStructure) {
    const yAxisX = inX(0) ? sx(0) : left;
    const xAxisY = inY(0) ? sy(0) : bottom;
    items.push({ kind: "line", role: "axis", style: "solid", width: WIDTH.axis, points: [[left, xAxisY], [right, xAxisY]] });
    items.push({ kind: "line", role: "axis", style: "solid", width: WIDTH.axis, points: [[yAxisX, top], [yAxisX, bottom]] });
    const stepX = doc.space.grid?.major ?? niceStep(ax.max - ax.min);
    const stepY = doc.space.grid?.major ?? niceStep(ay.max - ay.min);
    for (let x = Math.ceil(ax.min / stepX) * stepX; x <= ax.max + 1e-9; x += stepX) {
      if (Math.abs(sx(x) - yAxisX) > 1) items.push({ kind: "line", role: "tick", style: "solid", width: WIDTH.tick, points: [[sx(x), xAxisY - 2.5], [sx(x), xAxisY + 2.5]] });
    }
    for (let y = Math.ceil(ay.min / stepY) * stepY; y <= ay.max + 1e-9; y += stepY) {
      if (Math.abs(sy(y) - xAxisY) > 1) items.push({ kind: "line", role: "tick", style: "solid", width: WIDTH.tick, points: [[yAxisX - 2.5, sy(y)], [yAxisX + 2.5, sy(y)]] });
    }
    // Axis ends: the smallest and largest value of each axis, and the axis letters.
    const xMin = num(ax.min);
    const xMax = num(ax.max);
    placeBraille(items, boxes, xMin, [left, bottom + 9], printText ? formatSigned(ax.min) : undefined);
    placeBraille(items, boxes, xMax, [right - brailleWidth(xMax), bottom + 9], printText ? formatSigned(ax.max) : undefined);
    const yMin = num(ay.min);
    const yMax = num(ay.max);
    placeBraille(items, boxes, yMax, [left - 6 - brailleWidth(yMax), top], printText ? formatSigned(ay.max) : undefined);
    placeBraille(items, boxes, yMin, [left - 6 - brailleWidth(yMin), bottom - 5], printText ? formatSigned(ay.min) : undefined);
    placeBraille(items, boxes, ueb(axisLetter(ax.label, "x")), [right + 4, xAxisY - 2.5], printText ? axisLetter(ax.label, "x") : undefined);
    placeBraille(items, boxes, ueb(axisLetter(ay.label, "y")), [yAxisX + 4, top - 8], printText ? axisLetter(ay.label, "y") : undefined);
    const axisNote = [ax.label ? `across: ${ax.label}${ax.unit ? ` (${ax.unit})` : ""}` : "", ay.label ? `up: ${ay.label}${ay.unit ? ` (${ay.unit})` : ""}` : ""].filter(Boolean).join(", ");
    if (axisNote) addKey(key, "axes", `Axes, ${axisNote}`);
  }

  const nodes = new Map<string, [number, number]>();
  for (const el of doc.elements) if (el.type === "node") nodes.set(el.id, el.at);

  let lineIndex = 0;
  let keyIndex = 0;
  const nextKey = () => String.fromCharCode(65 + (keyIndex++ % 26));
  const componentCount: Record<string, number> = {};

  for (const el of doc.elements) {
    const height = el.relief?.heightMm;
    switch (el.type) {
      case "function": {
        const style = STYLES[lineIndex++ % STYLES.length]!;
        const compiled = tryCompileExpr(el.expr);
        if (!compiled.ok) break;
        const [d0, d1] = el.domain ?? [ax.min, ax.max];
        const lo = Math.max(d0, ax.min);
        const hi = Math.min(d1, ax.max);
        const runs = sampleFunction((x) => compiled.fn({ ...scope, x }), lo, hi, ay.min, ay.max);
        for (const run of runs) items.push({ kind: "line", role: "data", style, width: WIDTH.data, points: run.map(([x, y]) => [sx(x), sy(y)]), heightMm: height });
        const k = nextKey();
        const end = lastPoint(runs);
        if (end) placeBraille(items, boxes, ueb(k), clampLabel([sx(end[0]) + 3, sy(end[1]) - 9], W, H, ueb(k)), printText ? k : undefined);
        const lhs = el.label && /^[a-z]$/i.test(el.label) ? el.label : "y";
        addMathKey(key, k, `${k}, ${STYLE_WORDS[style]}: `, lhs, el.expr, scope, math);
        break;
      }
      case "curve":
      case "polygon":
      case "region": {
        const style = el.type === "region" ? "dashed" : STYLES[lineIndex++ % STYLES.length]!;
        const pts = el.points.map(([x, y]) => [sx(x), sy(y)] as [number, number]);
        items.push({ kind: "line", role: el.type === "curve" ? "data" : "outline", style, width: el.type === "curve" ? WIDTH.data : WIDTH.outline, points: pts, closed: el.type !== "curve" ? true : el.closed, heightMm: height });
        if (el.type === "region") for (const at of textureDots(pts, 4)) items.push({ kind: "dot", role: "texture", r: 0.5, at });
        if (el.label) {
          const k = nextKey();
          const c = centroid(pts);
          placeBraille(items, boxes, ueb(k), clampLabel([c[0] - 3, c[1] - 2.5], W, H, ueb(k)), printText ? k : undefined);
          addKey(key, k, `${k}, ${el.type === "region" ? "dotted texture area" : STYLE_WORDS[style]}: ${el.label}`);
        }
        break;
      }
      case "segment": {
        const a: [number, number] = [sx(el.from[0]), sy(el.from[1])];
        const b: [number, number] = [sx(el.to[0]), sy(el.to[1])];
        items.push({ kind: "line", role: "data", style: "solid", width: WIDTH.outline, points: [a, b], heightMm: height });
        if (el.arrow) for (const wing of arrowWings(a, b)) items.push({ kind: "line", role: "data", style: "solid", width: WIDTH.outline, points: wing });
        if (el.label) labelNear(el, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
        break;
      }
      case "point": {
        const at: [number, number] = [sx(el.at[0]), sy(el.at[1])];
        if (el.style === "cross") {
          items.push({ kind: "line", role: "point", style: "solid", width: WIDTH.outline, points: [[at[0] - 2.5, at[1] - 2.5], [at[0] + 2.5, at[1] + 2.5]] });
          items.push({ kind: "line", role: "point", style: "solid", width: WIDTH.outline, points: [[at[0] - 2.5, at[1] + 2.5], [at[0] + 2.5, at[1] - 2.5]] });
        } else items.push({ kind: "dot", role: "point", r: 1.8, at, hollow: el.style === "hollow" });
        if (el.label) labelNear(el, at);
        break;
      }
      case "node": {
        const at: [number, number] = [sx(el.at[0]), sy(el.at[1])];
        items.push({ kind: "dot", role: "node", r: 1.8, at });
        // Circuit corners need no words (their place is felt); graph nodes such as tree keys keep labels.
        if (el.label && !isCircuit) labelNear(el, at);
        break;
      }
      case "edge": {
        const p = nodes.get(el.from);
        const q = nodes.get(el.to);
        if (!p || !q) break;
        const a: [number, number] = [sx(p[0]), sy(p[1])];
        const b: [number, number] = [sx(q[0]), sy(q[1])];
        items.push({ kind: "line", role: "wire", style: "solid", width: WIDTH.wire, points: [a, b], heightMm: height });
        if (el.directed) for (const wing of arrowWings(a, b)) items.push({ kind: "line", role: "wire", style: "solid", width: WIDTH.wire, points: wing });
        if (el.component && el.component !== "wire") {
          const letter = COMPONENT_KEY[el.component] ?? "X";
          const n = (componentCount[letter] = (componentCount[letter] ?? 0) + 1);
          const tag = `${letter}${n}`;
          const mid: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
          // A small raised box on the wire marks where the component sits.
          items.push({ kind: "line", role: "outline", style: "solid", width: WIDTH.outline, closed: true, points: boxAround(mid, a, b) });
          const braille = ueb(tag);
          const vertical = Math.abs(b[0] - a[0]) < Math.abs(b[1] - a[1]);
          // Beside a vertical wire, above a horizontal one, never on top of the wire.
          const spot: [number, number] = vertical
            ? mid[0] + 7 + brailleWidth(braille) < W - MARGIN
              ? [mid[0] + 7, mid[1] - 2.5]
              : [mid[0] - 7 - brailleWidth(braille), mid[1] - 2.5]
            : [mid[0] - brailleWidth(braille) / 2, mid[1] - 12];
          placeBraille(items, boxes, braille, clampLabel(spot, W, H, braille), printText ? tag : undefined);
          addKey(key, tag, `${tag}: ${el.component}${el.value ? ` ${el.value}` : ""}`);
        } else if (el.label) labelNear(el, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
        break;
      }
      case "label": {
        const braille = ueb(el.text);
        const at: [number, number] = [sx(el.at[0]), sy(el.at[1])];
        const eq = el.math ? /^\s*([A-Za-z])\s*=\s*(.+)$/.exec(el.math) : null;
        if (eq) {
          const k = nextKey();
          placeBraille(items, boxes, ueb(k), clampLabel(at, W, H, ueb(k)), printText ? k : undefined);
          addMathKey(key, k, `${k}: `, eq[1]!, eq[2]!, {}, math);
        } else if ([...braille].length <= 8) placeBraille(items, boxes, braille, clampLabel(at, W, H, braille), printText ? el.text : undefined);
        else {
          const k = nextKey();
          placeBraille(items, boxes, ueb(k), clampLabel(at, W, H, ueb(k)), printText ? k : undefined);
          addKey(key, k, `${k}: ${el.text}`);
        }
        break;
      }
    }
  }

  // Landmarks: large dots, the same points the engine announces with a sound.
  if (!isCircuit) {
    for (const lm of doc.landmarks) {
      if (!inX(lm.at[0]) || !inY(lm.at[1])) continue;
      items.push({ kind: "dot", role: "landmark", r: 2.4, at: [sx(lm.at[0]), sy(lm.at[1])] });
    }
    if (doc.landmarks.length) {
      // One entry per position: "root and vertex (0, 0)".
      const byPlace = new Map<string, string[]>();
      for (const l of doc.landmarks) {
        const place = `(${formatSigned(l.at[0])}, ${formatSigned(l.at[1])})`;
        const kinds = byPlace.get(place) ?? [];
        if (!kinds.includes(l.kind)) kinds.push(l.kind);
        byPlace.set(place, kinds);
      }
      const list = [...byPlace].map(([place, kinds]) => `${kinds.join(" and ")} ${place}`).join("; ");
      addKey(key, "points", `Big dots, key points: ${list}`);
    }
  }
  addKey(key, "corner", "The raised triangle marks the top right corner.");

  function labelNear(el: Element, at: [number, number]) {
    const text = el.label ?? "";
    const braille = ueb(text);
    if ([...braille].length <= 6) placeBraille(items, boxes, braille, clampLabel([at[0] + 3, at[1] - 9], W, H, braille), printText ? text : undefined);
    else {
      const k = nextKey();
      placeBraille(items, boxes, ueb(k), clampLabel([at[0] + 3, at[1] - 9], W, H, ueb(k)), printText ? k : undefined);
      addKey(key, k, `${k}: ${text}`);
    }
  }

  const graphic: TactilePage = { widthMm: W, heightMm: H, title: doc.meta.title, items };
  return { graphic, key, pages: [graphic, ...keyPages(doc.meta.title, key, W, H, printText)], plot: { left, right, top, bottom } };
}

// ---------------------------------------------------------------- key pages

function addKey(key: KeyEntry[], k: string, print: string) {
  key.push({ key: k, print, braille: ueb(print) });
}

function addMathKey(key: KeyEntry[], k: string, prefix: string, lhs: string, expr: string, scope: Record<string, number>, math: MathCode) {
  let node: ExprNode;
  try {
    node = simplify(substitute(parseExpr(expr), scope));
  } catch {
    key.push({ key: k, print: `${prefix}${lhs} = ${expr}`, braille: ueb(`${prefix}${lhs} = ${expr}`) });
    return;
  }
  const printed = `${prefix}${lhs} = ${printExpr(node)}`;
  const body = math === "nemeth" ? `${NEMETH_OPEN}${BLANK}${nemethEquation(lhs, node)}${BLANK}${NEMETH_CLOSE}` : uebEquation(lhs, node);
  key.push({ key: k, print: printed, braille: `${ueb(prefix.trimEnd())}${BLANK}${body}` });
}

/** Put the live parameter values into the expression, so the key shows what the student felt. */
function substitute(node: ExprNode, scope: Record<string, number>): ExprNode {
  switch (node.t) {
    case "var":
      return node.name !== "x" && Object.hasOwn(scope, node.name)
        ? scope[node.name]! < 0
          ? { t: "neg", a: { t: "num", v: -scope[node.name]! } }
          : { t: "num", v: scope[node.name]! }
        : node;
    case "neg":
      return { t: "neg", a: substitute(node.a, scope) };
    case "bin":
      return { ...node, a: substitute(node.a, scope), b: substitute(node.b, scope) };
    case "call":
      return { ...node, args: node.args.map((a) => substitute(a, scope)) };
    default:
      return node;
  }
}

function keyPages(title: string, key: KeyEntry[], W: number, H: number, printText: boolean): TactilePage[] {
  const maxCells = Math.floor((W - 2 * MARGIN) / BRAILLE.cellWidth);
  const lines: { braille: string; print?: string }[] = [
    { braille: ueb(title), print: title },
    { braille: ueb("Key"), print: "Key" },
    ...key.map((k) => ({ braille: k.braille, print: k.print })),
  ];
  const wrapped: { braille: string; print?: string }[] = [];
  for (const line of lines) {
    const parts = wrapBraille(line.braille, maxCells);
    parts.forEach((p, i) => wrapped.push({ braille: p, print: i === 0 ? line.print : undefined }));
  }
  const perPage = Math.floor((H - 2 * MARGIN) / (printText ? BRAILLE.lineHeight + 5 : BRAILLE.lineHeight));
  const pages: TactilePage[] = [];
  for (let i = 0; i < wrapped.length; i += perPage) {
    const items: PageItem[] = [];
    wrapped.slice(i, i + perPage).forEach((line, row) => {
      const y = MARGIN + row * (printText ? BRAILLE.lineHeight + 5 : BRAILLE.lineHeight);
      items.push({ kind: "braille", role: "label", at: [MARGIN, y], text: line.braille });
      if (printText && line.print) items.push({ kind: "print", at: [MARGIN, y + 9], text: line.print, size: 3.2 });
    });
    pages.push({ widthMm: W, heightMm: H, title: `${title}, key`, items });
  }
  return pages;
}

/** Wrap Braille at blank cells; continuation lines start two cells in (a BANA runover). */
export function wrapBraille(text: string, maxCells: number): string[] {
  const chars = [...text];
  const out: string[] = [];
  let start = 0;
  let indent = "";
  while (start < chars.length) {
    const room = maxCells - indent.length;
    if (chars.length - start <= room) {
      out.push(indent + chars.slice(start).join(""));
      break;
    }
    let cut = start + room;
    while (cut > start && chars[cut] !== BLANK) cut--;
    if (cut === start) cut = start + room;
    out.push(indent + chars.slice(start, cut).join(""));
    start = cut;
    while (chars[start] === BLANK) start++;
    indent = BLANK + BLANK;
  }
  return out;
}

// ---------------------------------------------------------------- geometry helpers

function placeBraille(items: PageItem[], boxes: [number, number, number, number][], text: string, at: [number, number], print?: string) {
  if (!text || !isBraille(text)) return;
  const w = brailleWidth(text) + 2;
  const h = 7;
  const x = at[0];
  let y = at[1];
  // Move down a line at a time until the label no longer overlaps another label.
  for (let tries = 0; tries < 6 && boxes.some((b) => overlaps(b, [x - 1, y - 1, w, h])); tries++) y += 8;
  boxes.push([x - 1, y - 1, w, h]);
  items.push({ kind: "braille", role: "label", at: [x, y], text });
  if (print) items.push({ kind: "print", at: [x, y + 9], text: print, size: 3 });
}

const overlaps = (a: [number, number, number, number], b: [number, number, number, number]) =>
  a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];

function clampLabel(at: [number, number], W: number, H: number, braille: string): [number, number] {
  return [Math.min(Math.max(at[0], MARGIN), W - MARGIN - brailleWidth(braille)), Math.min(Math.max(at[1], MARGIN + 12), H - MARGIN - 6)];
}

/** Sample y = f(x) and split it where it leaves the visible range, clipping at the edges. */
export function sampleFunction(f: (x: number) => number, x0: number, x1: number, yMin: number, yMax: number, n = 600): [number, number][][] {
  const runs: [number, number][][] = [];
  let run: [number, number][] = [];
  let prev: [number, number] | null = null;
  const inside = (y: number) => y >= yMin && y <= yMax;
  /** Where the step from an inside point to an outside point crosses the top or bottom edge. */
  const clipY = (inPt: [number, number], outPt: [number, number]): [number, number] => {
    const edge = outPt[1] > yMax ? yMax : yMin;
    const t = (edge - inPt[1]) / (outPt[1] - inPt[1]);
    return [inPt[0] + t * (outPt[0] - inPt[0]), edge];
  };
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    const y = f(x);
    const cur: [number, number] | null = Number.isFinite(y) ? [x, y] : null;
    if (cur && inside(cur[1])) {
      if (prev && !inside(prev[1]) && run.length === 0) run.push(clipY(cur, prev));
      run.push(cur);
    } else {
      if (cur && prev && inside(prev[1])) run.push(clipY(prev, cur));
      if (run.length > 1) runs.push(run);
      run = [];
    }
    prev = cur;
  }
  if (run.length > 1) runs.push(run);
  return runs;
}

function lastPoint(runs: [number, number][][]): [number, number] | null {
  const last = runs[runs.length - 1];
  return last ? last[last.length - 1]! : null;
}

function arrowWings(a: [number, number], b: [number, number]): [number, number][][] {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const L = 5;
  return [-0.45, 0.45].map((d) => [[b[0] - L * Math.cos(ang + d), b[1] - L * Math.sin(ang + d)], b] as [number, number][]);
}

function boxAround(mid: [number, number], a: [number, number], b: [number, number]): [number, number][] {
  const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const c = Math.cos(ang);
  const s = Math.sin(ang);
  const hw = 4;
  const hh = 2;
  return [
    [-hw, -hh],
    [hw, -hh],
    [hw, hh],
    [-hw, hh],
  ].map(([u, v]) => [mid[0] + u! * c - v! * s, mid[1] + u! * s + v! * c] as [number, number]);
}

function centroid(pts: [number, number][]): [number, number] {
  const sum = pts.reduce((acc, p) => [acc[0] + p[0], acc[1] + p[1]] as [number, number], [0, 0] as [number, number]);
  return [sum[0] / pts.length, sum[1] / pts.length];
}

/** A grid of small dots inside a polygon: the "dotted texture" that marks an area by touch. */
function textureDots(poly: [number, number][], spacing: number): [number, number][] {
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  const out: [number, number][] = [];
  for (let y = Math.min(...ys) + spacing / 2; y < Math.max(...ys); y += spacing) {
    for (let x = Math.min(...xs) + spacing / 2; x < Math.max(...xs); x += spacing) {
      if (pointInPolygon([x, y], poly) && edgeDistance([x, y], poly) > 2) out.push([x, y]);
    }
  }
  return out.slice(0, 4000);
}

function pointInPolygon(p: [number, number], poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function edgeDistance(p: [number, number], poly: [number, number][]): number {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j]!;
    const b = poly[i]!;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
  }
  return best;
}

const formatSigned = (v: number) => (v < 0 ? "-" : "") + formatNumber(v);

function axisLetter(label: string | undefined, fallback: string): string {
  // A one-letter axis label is used as is; longer labels go to the key and the axis keeps its letter.
  return label && /^[A-Za-z]$/.test(label) ? label : fallback;
}

/** Math in the chosen code, for callers that want a single expression (for example a teacher preview). */
export function mathBraille(expr: string, math: MathCode): string | null {
  try {
    const node = parseExpr(expr);
    return math === "nemeth" ? nemeth(node) : uebMath(node);
  } catch {
    return null;
  }
}
