import { layoutTactile, type TactilePage } from "@unseen/braille";
import {
  SURFACE_PRESETS,
  buildSurface,
  docFromBarChart,
  presetById,
} from "@unseen/engine";
import type { TactileDoc } from "@unseen/tactile-schema";
import { samplePage } from "../relief/sample";
import { FIELD, FIELD_IDS, fieldCenter, type Vec3 } from "./director";

/** Contour lines each way across the surface. */
const CONTOURS = 11;

/** How far each Learn page stands up from the desk, in radians (70 degrees). */
const STAND = (70 * Math.PI) / 180;

/** The real diagram a Learn page shows, or null for the surface, which is not a flat page. */
export function fieldDoc(id: (typeof FIELD_IDS)[number]): TactileDoc | null {
  switch (id) {
    case "circuit":
      return presetById("preset-series-circuit")?.doc ?? null;
    case "molecule":
      return presetById("preset-water")?.doc ?? null;
    case "triangle":
      return presetById("preset-right-triangle")?.doc ?? null;
    case "chart":
      return docFromBarChart({
        id: "film-rainfall",
        title: "Monthly rainfall",
        categories: ["Jan", "Feb", "Mar", "Apr", "May", "Jun"],
        values: [18, 25, 41, 35, 22, 64],
        unit: "millimetres",
        valueLabel: "rainfall",
      });
    case "surface":
      return null;
  }
}

/** The printed page a Learn diagram is drawn from. */
export const learnPage = (doc: TactileDoc): TactilePage =>
  layoutTactile(doc, { paper: "print-small", printText: false }).graphic;

/**
 * Where a place on Learn page k stands in the world, in page millimetres. Each page stands on the desk
 * leaning back, facing the camera that approaches from behind the point: page right is world -x, page up
 * rises and leans away.
 */
export function onLearnPage(
  k: number,
  page: Pick<TactilePage, "widthMm" | "heightMm">,
  paperY: number,
): (at: readonly [number, number]) => Vec3 {
  const [cx, cz] = fieldCenter(k);
  const scale = FIELD.width / page.widthMm;
  const half = (page.heightMm / 2) * scale;
  return ([mx, my]) => {
    const up = (page.heightMm / 2 - my) * scale;
    return [
      cx - (mx - page.widthMm / 2) * scale,
      paperY + 0.05 + (up + half) * Math.sin(STAND),
      cz + up * Math.cos(STAND),
    ];
  };
}

/** Learn's surface, the engine's "hills", and where its grid places stand in the world. */
export function hills(k: number, paperY: number) {
  const made = buildSurface({
    expr: SURFACE_PRESETS.find((s) => s.id === "hills")!.expr,
    n: 40,
  });
  if (!made.ok) return null;
  const { n, z, zMin, zMax } = made.surface;
  const [cx, cz] = fieldCenter(k);
  const size = FIELD.width * 0.8;
  return {
    last: n - 1,
    height: (gi: number, gj: number) => z[gj]?.[gi] ?? zMin,
    place: (u: number, v: number, high: number): Vec3 => [
      cx - (u - 0.5) * size,
      paperY + 0.05 + ((high - zMin) / (zMax - zMin || 1)) * 2.4,
      cz + (v - 0.5) * size,
    ],
  };
}

/** Five real diagrams as world-space points along the corridor, each tagged with its index. */
export function buildField(
  perDiagram: number,
  paperY: number,
  random: () => number,
): { positions: Float32Array; index: Float32Array } {
  const pos: number[] = [];
  const idx: number[] = [];
  FIELD_IDS.forEach((id, k) => {
    const doc = fieldDoc(id);
    if (doc) {
      const page = learnPage(doc);
      const place = onLearnPage(k, page, paperY);
      for (const at of samplePage(page, perDiagram, random)) {
        pos.push(...place(at));
        idx.push(k);
      }
      return;
    }
    // Drawn as the 3D surfaces page draws it: rows and columns of contour, not a cloud of dots.
    const land = hills(k, paperY);
    if (!land) return;
    const { last, height, place } = land;
    for (let i = 0; i < perDiagram; i++) {
      const along = random() * last;
      const line = Math.round(
        Math.floor(random() * CONTOURS) * (last / (CONTOURS - 1)),
      );
      const from = Math.min(last - 1, Math.floor(along));
      const t = along - from;
      const row = random() < 0.5;
      const high = row
        ? height(from, line) * (1 - t) + height(from + 1, line) * t
        : height(line, from) * (1 - t) + height(line, from + 1) * t;
      const [u, v] = row ? [along, line] : [line, along];
      pos.push(...place(u / last, v / last, high));
      idx.push(k);
    }
  });
  return { positions: new Float32Array(pos), index: new Float32Array(idx) };
}
