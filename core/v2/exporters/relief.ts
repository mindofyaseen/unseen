import { brailleDots, dashPattern, layoutTactile, type PageItem, type PaperId } from "@unseen/braille";
import { simplifyLine, dashed } from "@unseen/relief";
import type { TactileDoc } from "@unseen/tactile-schema";
import { checkWatertight, circle, dome, frustum, toBinaryStl, type Solid, type Tri, type WatertightReport } from "./mesh";

/**
 * Multi height 3D relief (Unseen 2.0, item 3.2). Every kind of thing stands at its own height so a
 * finger tells them apart: the data line is tallest after key points, axes are low, Braille dots are
 * round domes. Every solid is checked for holes and flipped faces before the file is made, and the
 * check travels with the file as a badge. Defaults: docs/research/VERIFIED_FACTS.md.
 */
export interface ReliefSpec {
  base: number;
  /** Height above the plate and width, by role. */
  heights: Record<"axis" | "tick" | "data" | "wire" | "outline" | "landmark" | "point" | "texture" | "orientation", number>;
  widths: { data: number; axis: number; keyPoint: number };
  braille: { diameter: number; height: number };
  sink: number;
}

export const RELIEF_V2: ReliefSpec = {
  base: 2.0,
  heights: { axis: 0.6, tick: 0.6, data: 1.2, wire: 1.0, outline: 0.9, landmark: 1.6, point: 1.4, texture: 0.4, orientation: 1.0 },
  widths: { data: 1.6, axis: 0.8, keyPoint: 2.4 },
  braille: { diameter: 1.5, height: 0.7 },
  sink: 0.2,
};

export interface ReliefResult {
  stl: ArrayBuffer;
  check: WatertightReport;
  sizeMm: [number, number, number];
  /** One sentence for the badge and for a screen reader. */
  badge: string;
}

function ridge(points: [number, number][], width: number, z0: number, z1: number): Tri[][] {
  const r = width / 2;
  const out: Tri[][] = [];
  for (let i = 0; i + 1 < points.length; i++) {
    const [x0, y0] = points[i]!;
    const [x1, y1] = points[i + 1]!;
    const len = Math.hypot(x1 - x0, y1 - y0);
    if (len < 1e-3) continue;
    const nx = (-(y1 - y0) / len) * r;
    const ny = ((x1 - x0) / len) * r;
    out.push(frustum([[x0 + nx, y0 + ny], [x0 - nx, y0 - ny], [x1 - nx, y1 - ny], [x1 + nx, y1 + ny]], z0, z1));
  }
  for (const p of points) out.push(frustum(circle(p, r, 8), z0, z1));
  return out;
}

export function reliefV2(doc: TactileDoc, options: { paper?: PaperId; params?: Record<string, number>; spec?: ReliefSpec } = {}): ReliefResult {
  const spec = options.spec ?? RELIEF_V2;
  const page = layoutTactile(doc, { paper: options.paper ?? "print-small", printText: false, params: options.params }).graphic;
  const W = page.widthMm;
  const H = page.heightMm;
  const P = (x: number, y: number): [number, number] => [x, H - y];
  const top = spec.base;
  const z0 = top - spec.sink;
  const solids: Solid[] = [{ role: "base", tris: frustum([P(0, H), P(W, H), P(W, 0), P(0, 0)], 0, top) }];
  const heightOf = (role: string) => spec.heights[role as keyof ReliefSpec["heights"]] ?? spec.heights.outline;
  const add = (role: string, tris: Tri[]) => solids.push({ role, tris });
  const item = (it: PageItem) => {
    switch (it.kind) {
      case "line": {
        const width = it.role === "data" ? spec.widths.data : it.role === "axis" || it.role === "tick" ? spec.widths.axis : it.width;
        const z1 = top + (it.heightMm ?? heightOf(it.role));
        const pts = it.closed ? [...it.points, it.points[0]!] : it.points;
        const dash = dashPattern(it.style);
        const pieces = dash ? dashed(simplifyLine(pts, 0.05), dash) : [simplifyLine(pts, 0.05)];
        for (const piece of pieces) for (const t of ridge(piece.map(([x, y]) => P(x, y)), width, z0, z1)) add(it.role, t);
        return;
      }
      case "dot": {
        const z1 = top + heightOf(it.role);
        const r = it.role === "landmark" ? spec.widths.keyPoint / 2 : it.r;
        if (it.hollow) for (const t of ridge([...circle(P(it.at[0], it.at[1]), r, 16), P(it.at[0] + r, it.at[1])], 0.9, z0, z1)) add(it.role, t);
        else add(it.role, frustum(circle(P(it.at[0], it.at[1]), r, 16), z0, z1, 0.7));
        return;
      }
      case "area":
        // Areas stay a low texture, never a solid block a finger cannot read across.
        return;
      case "braille":
        for (const [x, y] of brailleDots(it.text, it.at)) add("braille", dome(P(x, y), spec.braille.diameter, spec.braille.height, z0, top));
        return;
      case "print":
        return;
    }
  };
  for (const it of page.items) item(it);
  const check = checkWatertight(solids);
  let maxZ = 0;
  for (const s of solids) for (const t of s.tris) for (const v of t) maxZ = Math.max(maxZ, v[2]);
  const badge = check.ok
    ? `Watertight: all ${check.solids} solids are closed, with no holes or flipped faces.`
    : `Not watertight: ${check.open} solids have holes and ${check.flipped} have flipped faces. Do not print this file.`;
  return { stl: toBinaryStl(solids, `Unseen relief v2: ${page.title}`), check, sizeMm: [W, H, Math.round(maxZ * 100) / 100], badge };
}
