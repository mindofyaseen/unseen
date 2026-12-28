/**
 * Closed solids for a tactile relief, each kept apart so that each can be proved watertight before
 * the file is made (Unseen 2.0, item 3.2). A solid is watertight when every edge is used by exactly
 * two of its triangles, once in each direction: then it has no hole and its faces all point out.
 */
export type V3 = [number, number, number];
export type Tri = [V3, V3, V3];
export interface Solid {
  role: string;
  tris: Tri[];
}

export interface WatertightReport {
  ok: boolean;
  solids: number;
  triangles: number;
  /** Solids with an edge used once (a hole) or more than twice. */
  open: number;
  /** Solids where two faces meeting at an edge point different ways. */
  flipped: number;
  /** Triangles with no area. */
  degenerate: number;
}

const key = (v: V3) => `${Math.round(v[0] * 1e4)},${Math.round(v[1] * 1e4)},${Math.round(v[2] * 1e4)}`;

export function checkSolid(s: Solid): { open: boolean; flipped: boolean; degenerate: number } {
  const directed = new Map<string, number>();
  let degenerate = 0;
  for (const t of s.tris) {
    const k = t.map(key);
    if (k[0] === k[1] || k[1] === k[2] || k[0] === k[2]) {
      degenerate++;
      continue;
    }
    for (let i = 0; i < 3; i++) {
      const e = `${k[i]}|${k[(i + 1) % 3]}`;
      directed.set(e, (directed.get(e) ?? 0) + 1);
    }
  }
  let open = false;
  let flipped = false;
  for (const [e, n] of directed) {
    const [a, b] = e.split("|");
    const back = directed.get(`${b}|${a}`) ?? 0;
    if (n > 1) flipped = true;
    if (back === 0) open = true;
    else if (back !== n) flipped = true;
  }
  return { open, flipped, degenerate };
}

export function checkWatertight(solids: readonly Solid[]): WatertightReport {
  let open = 0;
  let flipped = 0;
  let degenerate = 0;
  let triangles = 0;
  for (const s of solids) {
    const r = checkSolid(s);
    triangles += s.tris.length;
    if (r.open) open++;
    if (r.flipped) flipped++;
    degenerate += r.degenerate;
  }
  return { ok: open === 0 && flipped === 0 && degenerate === 0 && solids.length > 0, solids: solids.length, triangles, open, flipped, degenerate };
}

/** Signed area of a polygon in the plane: positive when counter clockwise. */
function area(poly: [number, number][]): number {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) a += (poly[j]![0] - poly[i]![0]) * (poly[j]![1] + poly[i]![1]);
  return -a / 2;
}

/** A convex polygon raised from z0 to z1, its top scaled towards the middle by scaleTop. */
export function frustum(polygon: [number, number][], z0: number, z1: number, scaleTop = 1): Tri[] {
  const poly = area(polygon) < 0 ? [...polygon].reverse() : polygon;
  const n = poly.length;
  const cx = poly.reduce((s, p) => s + p[0], 0) / n;
  const cy = poly.reduce((s, p) => s + p[1], 0) / n;
  const bottom = poly.map(([x, y]) => [x, y, z0] as V3);
  const top = poly.map(([x, y]) => [cx + (x - cx) * scaleTop, cy + (y - cy) * scaleTop, z1] as V3);
  const tris: Tri[] = [];
  for (let i = 1; i < n - 1; i++) {
    tris.push([top[0]!, top[i]!, top[i + 1]!]);
    tris.push([bottom[0]!, bottom[i + 1]!, bottom[i]!]);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    tris.push([bottom[i]!, bottom[j]!, top[j]!]);
    tris.push([bottom[i]!, top[j]!, top[i]!]);
  }
  return tris;
}

export function circle(c: [number, number], r: number, n: number): [number, number][] {
  return Array.from({ length: n }, (_, i) => [c[0] + r * Math.cos((2 * Math.PI * i) / n), c[1] + r * Math.sin((2 * Math.PI * i) / n)] as [number, number]);
}

/**
 * A round Braille dot: a short post sunk into the plate, then a spherical cap. Diameter and height
 * follow the verified defaults (1.5 mm wide, 0.7 mm high; docs/research/VERIFIED_FACTS.md).
 */
export function dome(c: [number, number], diameter: number, height: number, z0: number, zTop: number, segments = 16, rings = 4): Tri[] {
  const R = diameter / 2;
  const rs = (R * R + height * height) / (2 * height);
  const zc = zTop + height - rs;
  const ringAt = (z: number) => Math.sqrt(Math.max(0, rs * rs - (z - zc) ** 2));
  const levels: { z: number; r: number }[] = [{ z: z0, r: R }, { z: zTop, r: R }];
  for (let k = 1; k < rings; k++) {
    const z = zTop + (height * k) / rings;
    levels.push({ z, r: ringAt(z) });
  }
  const loops = levels.map(({ z, r }) => circle(c, r, segments).map(([x, y]) => [x, y, z] as V3));
  const apex: V3 = [c[0], c[1], zTop + height];
  const tris: Tri[] = [];
  const b = loops[0]!;
  for (let i = 1; i < segments - 1; i++) tris.push([b[0]!, b[i + 1]!, b[i]!]);
  for (let l = 0; l + 1 < loops.length; l++) {
    const lo = loops[l]!;
    const hi = loops[l + 1]!;
    for (let i = 0; i < segments; i++) {
      const j = (i + 1) % segments;
      tris.push([lo[i]!, lo[j]!, hi[j]!]);
      tris.push([lo[i]!, hi[j]!, hi[i]!]);
    }
  }
  const last = loops.at(-1)!;
  for (let i = 0; i < segments; i++) tris.push([last[i]!, last[(i + 1) % segments]!, apex]);
  return tris;
}

export function toBinaryStl(solids: readonly Solid[], header: string): ArrayBuffer {
  const count = solids.reduce((s, x) => s + x.tris.length, 0);
  const buf = new ArrayBuffer(84 + count * 50);
  const view = new DataView(buf);
  new Uint8Array(buf, 0, 80).set(new TextEncoder().encode(header.replace(/[^\x20-\x7e]/g, "?").slice(0, 80)));
  view.setUint32(80, count, true);
  let o = 84;
  for (const s of solids)
    for (const [a, b, c] of s.tris) {
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz) || 1;
      for (const v of [nx / len, ny / len, nz / len, ...a, ...b, ...c]) {
        view.setFloat32(o, v, true);
        o += 4;
      }
      view.setUint16(o, 0, true);
      o += 2;
    }
  return buf;
}
