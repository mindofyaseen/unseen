import { BRAILLE, brailleDots, dashPattern, type PageItem, type Role, type TactilePage } from "@unseen/braille";

/**
 * A tactile page as a 3D printable raised relief (binary STL, millimetres).
 *
 * The page sits on a flat base plate. Every raised item is its own small closed solid that sinks
 * 0.2 mm into the plate, so slicers (PrusaSlicer, Cura, Bambu Studio) merge them into one print.
 * The heights below are the calibrated defaults: data lines stand clearly above axes, Braille
 * dots follow 3D printed Braille guidance (about 1.6 mm wide, 0.7 mm high, flat topped so they
 * print cleanly), and key points are the tallest features so a finger finds them first.
 * An element's `relief.heightMm` in the Tactile document overrides the data line height.
 */

export interface ReliefHeights {
  base: number;
  axis: number;
  tick: number;
  data: number;
  wire: number;
  outline: number;
  landmark: number;
  point: number;
  texture: number;
  braille: number;
  orientation: number;
}

export const DEFAULT_HEIGHTS: ReliefHeights = {
  base: 2.0,
  axis: 0.8,
  tick: 0.8,
  data: 1.2,
  wire: 1.0,
  outline: 1.0,
  landmark: 1.6,
  point: 1.2,
  texture: 0.5,
  braille: 0.7,
  orientation: 1.0,
};

/** 3D printed Braille dot: base diameter and the share of it left as a flat top. */
const BRAILLE_DOT = { diameter: 1.6, topScale: 0.55 };
const SINK = 0.2;

type V3 = [number, number, number];
type Tri = [V3, V3, V3];

export interface StlResult {
  bytes: ArrayBuffer;
  triangles: number;
  sizeMm: [number, number, number];
}

export function pageToStl(page: TactilePage, heights: Partial<ReliefHeights> = {}): StlResult {
  const h = { ...DEFAULT_HEIGHTS, ...heights };
  const tris: Tri[] = [];
  const W = page.widthMm;
  const H = page.heightMm;
  // Page y runs down, print y runs up: flip so Braille reads correctly from above.
  const P = (x: number, y: number): [number, number] => [x, H - y];
  const top = h.base;

  prism(tris, [P(0, H), P(W, H), P(W, 0), P(0, 0)], 0, h.base);

  const heightFor = (role: Role, override?: number) => override ?? (h[role as keyof ReliefHeights] as number | undefined) ?? h.outline;

  for (const item of page.items) addItem(item);

  function addItem(item: PageItem) {
    switch (item.kind) {
      case "line": {
        const z1 = top + heightFor(item.role, item.heightMm);
        const pts = item.closed ? [...item.points, item.points[0]!] : item.points;
        const dash = dashPattern(item.style);
        const pieces = dash ? dashed(simplifyLine(pts, 0.05), dash) : [simplifyLine(pts, 0.05)];
        for (const piece of pieces) ridge(tris, piece.map(([x, y]) => P(x, y)), item.width, top - SINK, z1);
        break;
      }
      case "dot": {
        const z1 = top + heightFor(item.role);
        const c = P(item.at[0], item.at[1]);
        if (item.hollow) ridge(tris, circlePoints(c, item.r, 16, true), 0.9, top - SINK, z1);
        else frustum(tris, circlePoints(c, item.r, 16), 0.7, top - SINK, z1);
        break;
      }
      case "area":
        prism(tris, item.points.map(([x, y]) => P(x, y)), top - SINK, top + heightFor(item.role));
        break;
      case "braille":
        for (const [x, y] of brailleDots(item.text, item.at)) {
          frustum(tris, circlePoints(P(x, y), BRAILLE_DOT.diameter / 2, 10), BRAILLE_DOT.topScale, top - SINK, top + h.braille);
        }
        break;
      case "print":
        break;
    }
  }

  // Counted one by one: a page of textures has more corners than a function call can take as arguments.
  let maxZ = 0;
  for (const tri of tris) for (const [, , z] of tri) if (z > maxZ) maxZ = z;
  return { bytes: toBinaryStl(tris, `Unseen tactile relief: ${page.title}`), triangles: tris.length, sizeMm: [W, H, maxZ] };
}

// ---------------------------------------------------------------- solids

/** Signed area of a 2D polygon: positive when counter clockwise. */
function area(poly: [number, number][]): number {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += (poly[j]![0] - poly[i]![0]) * (poly[j]![1] + poly[i]![1]);
  return a / 2;
}

const ccw = (poly: [number, number][]) => (area(poly) < 0 ? [...poly].reverse() : poly);

/**
 * A straight sided solid from a convex polygon at the bottom to the same polygon, scaled towards
 * its centre by `scaleTop`, at the top. scaleTop 1 gives a prism.
 */
function frustum(tris: Tri[], polygon: [number, number][], scaleTop: number, z0: number, z1: number) {
  const poly = ccw(polygon);
  const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
  const cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
  const bottom = poly.map(([x, y]) => [x, y, z0] as V3);
  const topRing = poly.map(([x, y]) => [cx + (x - cx) * scaleTop, cy + (y - cy) * scaleTop, z1] as V3);
  const n = poly.length;
  for (let i = 1; i < n - 1; i++) {
    tris.push([topRing[0]!, topRing[i]!, topRing[i + 1]!]);
    tris.push([bottom[0]!, bottom[i + 1]!, bottom[i]!]);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    tris.push([bottom[i]!, bottom[j]!, topRing[j]!]);
    tris.push([bottom[i]!, topRing[j]!, topRing[i]!]);
  }
}

const prism = (tris: Tri[], polygon: [number, number][], z0: number, z1: number) => frustum(tris, polygon, 1, z0, z1);

/** A raised line: a box along each segment and a round post at each joint, so corners stay solid. */
function ridge(tris: Tri[], pts: [number, number][], width: number, z0: number, z1: number) {
  const r = width / 2;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, y0] = pts[i]!;
    const [x1, y1] = pts[i + 1]!;
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 1e-6) continue;
    const nx = (-(y1 - y0) / len) * r;
    const ny = ((x1 - x0) / len) * r;
    prism(tris, [[x0 + nx, y0 + ny], [x0 - nx, y0 - ny], [x1 - nx, y1 - ny], [x1 + nx, y1 + ny]], z0, z1);
  }
  for (const p of pts) prism(tris, circlePoints(p, r, 8), z0, z1);
}

function circlePoints(c: [number, number], r: number, n: number, closed = false): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) out.push([c[0] + r * Math.cos((2 * Math.PI * i) / n), c[1] + r * Math.sin((2 * Math.PI * i) / n)]);
  if (closed) out.push(out[0]!);
  return out;
}

/** Drop points that add no shape (less than `tol` mm off the line), to keep files small. */
export function simplifyLine(pts: [number, number][], tol: number): [number, number][] {
  if (pts.length < 3) return pts;
  const keep = new Array<boolean>(pts.length).fill(false);
  keep[0] = keep[pts.length - 1] = true;
  const stack: [number, number][] = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    const [ax, ay] = pts[a]!;
    const [bx, by] = pts[b]!;
    const len = Math.hypot(bx - ax, by - ay);
    let best = -1;
    let bestD = tol;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = pts[i]!;
      // A closed ring starts and ends at the same point: measure from that point, or the whole
      // ring would be dropped (contours, polygons and region outlines vanished from the relief).
      const d = len < 1e-9 ? Math.hypot(px - ax, py - ay) : Math.abs((bx - ax) * (ay - py) - (ax - px) * (by - ay)) / len;
      if (d > bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best >= 0) {
      keep[best] = true;
      stack.push([a, best], [best, b]);
    }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Cut a polyline into dashes of `on` mm separated by gaps of `off` mm. */
export function dashed(pts: [number, number][], [on, off]: [number, number]): [number, number][][] {
  const out: [number, number][][] = [];
  let drawing = true;
  let left = on;
  let cur: [number, number][] = [pts[0]!];
  for (let i = 0; i + 1 < pts.length; i++) {
    let [x0, y0] = pts[i]!;
    const [x1, y1] = pts[i + 1]!;
    let seg = Math.hypot(x1 - x0, y1 - y0);
    while (seg > 1e-9) {
      const step = Math.min(seg, left);
      const t = step / seg;
      const x = x0 + (x1 - x0) * t;
      const y = y0 + (y1 - y0) * t;
      if (drawing) cur.push([x, y]);
      seg -= step;
      left -= step;
      x0 = x;
      y0 = y;
      if (left <= 1e-9) {
        if (drawing && cur.length > 1) out.push(cur);
        drawing = !drawing;
        left = drawing ? on : off;
        cur = [[x, y]];
      }
    }
  }
  if (drawing && cur.length > 1) out.push(cur);
  return out;
}

// ---------------------------------------------------------------- binary STL

function toBinaryStl(tris: Tri[], header: string): ArrayBuffer {
  const buf = new ArrayBuffer(84 + tris.length * 50);
  const view = new DataView(buf);
  const head = new TextEncoder().encode(header.replace(/[^\x20-\x7e]/g, "?").slice(0, 80));
  new Uint8Array(buf, 0, 80).set(head);
  view.setUint32(80, tris.length, true);
  let o = 84;
  for (const [a, b, c] of tris) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    for (const v of [nx, ny, nz, ...a, ...b, ...c]) {
      view.setFloat32(o, v, true);
      o += 4;
    }
    view.setUint16(o, 0, true);
    o += 2;
  }
  return buf;
}

/** Read the triangles back (for tests and for a quick size check before download). */
export function readBinaryStl(bytes: ArrayBuffer): { count: number; normals: V3[]; vertices: V3[] } {
  const view = new DataView(bytes);
  const count = view.getUint32(80, true);
  const normals: V3[] = [];
  const vertices: V3[] = [];
  for (let i = 0; i < count; i++) {
    const o = 84 + i * 50;
    const f = (k: number) => view.getFloat32(o + k * 4, true);
    normals.push([f(0), f(1), f(2)]);
    vertices.push([f(3), f(4), f(5)], [f(6), f(7), f(8)], [f(9), f(10), f(11)]);
  }
  return { count, normals, vertices };
}

export { BRAILLE };
export { PRINTER_PRESETS, presetHeights, slicerConfig, snapHeights, type PrinterPreset } from "./printers";
