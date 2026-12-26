import type { PageItem, TactilePage } from "@unseen/braille";

/** Lines on the page that carry the diagram itself; axes, ticks and labels stay out of the dark. */
const DRAWN = new Set(["data", "wire", "outline", "landmark", "point", "node"]);

type P2 = [number, number];

/** Every stroke that carries the diagram, in page millimetres; dots become small closed rings. */
export function drawnStrokes(
  items: readonly PageItem[],
): { pts: P2[]; closed: boolean }[] {
  const out: { pts: P2[]; closed: boolean }[] = [];
  for (const it of items) {
    if (it.kind === "line" && DRAWN.has(it.role))
      out.push({ pts: it.points, closed: !!it.closed });
    else if (it.kind === "area" && DRAWN.has(it.role))
      out.push({ pts: it.points, closed: true });
    else if (it.kind === "dot" && DRAWN.has(it.role)) {
      const ring: P2[] = Array.from({ length: 24 }, (_, i) => [
        it.at[0] + Math.cos((i / 24) * 2 * Math.PI) * it.r,
        it.at[1] + Math.sin((i / 24) * 2 * Math.PI) * it.r,
      ]);
      out.push({ pts: ring, closed: true });
    }
  }
  return out;
}

/**
 * Points spread evenly along every drawn stroke of a tactile page, in page millimetres. The same
 * page a student would print, so the stage shows the real diagram.
 */
export function samplePage(
  page: TactilePage,
  n: number,
  random: () => number,
): P2[] {
  const segs: { a: P2; b: P2; len: number }[] = [];
  for (const s of drawnStrokes(page.items)) {
    const pts = s.closed ? [...s.pts, s.pts[0]!] : s.pts;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!;
      const b = pts[i]!;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len > 0) segs.push({ a, b, len });
    }
  }
  const total = segs.reduce((t, s) => t + s.len, 0);
  if (!total) return [];
  const out: P2[] = [];
  let seg = 0;
  let before = 0;
  for (let i = 0; i < n; i++) {
    const at = ((i + random()) / n) * total;
    while (seg < segs.length - 1 && before + segs[seg]!.len < at)
      before += segs[seg++]!.len;
    const s = segs[seg]!;
    const t = Math.min(1, Math.max(0, (at - before) / s.len));
    out.push([s.a[0] + (s.b[0] - s.a[0]) * t, s.a[1] + (s.b[1] - s.a[1]) * t]);
  }
  return out;
}
