import { curvesOf, keyPoints, speakNumber } from "@unseen/engine";
import type { TactileDoc, Vec2 } from "@unseen/tactile-schema";

/**
 * Sonar ping (Unseen 2.0, item 1.5). Press P and every curve and key point near you answers with an
 * echo: sooner when closer, panned to its side, higher when above you and lower when below. The
 * idea of locating things by echoes follows Andrade et al. 2021 (ACM TACCESS) and the GI 2026 demo;
 * the mapping below is our design. Distances are in shares of the view, so every graph feels alike.
 */
export interface Echo {
  id: string;
  kind: "curve" | "keypoint";
  /** Where the nearest part of it is. */
  at: Vec2;
  /** Share of the view's diagonal, 0 to about 1.4. */
  distance: number;
  /** -1 left to 1 right. */
  pan: number;
  /** -1 below to 1 above. */
  rise: number;
  delayMs: number;
  gain: number;
  hz: number;
}

export const SONAR = { maxEchoes: 4, reach: 0.5, baseDelayMs: 80, msPerUnit: 700, baseHz: 660 } as const;

export function sonarEchoes(doc: TactileDoc, from: Vec2, values: Readonly<Record<string, number>> = {}): Echo[] {
  const { x, y } = doc.space;
  const w = x.max - x.min;
  const h = y.max - y.min;
  const norm = ([px, py]: Vec2): [number, number] => [(px - from[0]) / w, (py - from[1]) / h];
  const found: { id: string; kind: Echo["kind"]; at: Vec2 }[] = [];
  for (const c of curvesOf(doc, values)) {
    let best: { at: Vec2; d: number } | null = null;
    const n = 400;
    for (let i = 0; i <= n; i++) {
      const px = c.a + ((c.b - c.a) * i) / n;
      const py = c.f(px);
      if (!Number.isFinite(py) || py < y.min || py > y.max) continue;
      const [dx, dy] = norm([px, py]);
      const d = Math.hypot(dx, dy);
      if (!best || d < best.d) best = { at: [px, py], d };
    }
    if (best) found.push({ id: c.id, kind: "curve", at: best.at });
  }
  for (const k of keyPoints(doc, values)) found.push({ id: k.id, kind: "keypoint", at: k.at });
  return found
    .map(({ id, kind, at }) => {
      const [dx, dy] = norm(at);
      const distance = Math.hypot(dx, dy);
      const dir = distance > 1e-9 ? distance : 1;
      return {
        id,
        kind,
        at,
        distance,
        pan: Math.max(-1, Math.min(1, dx / dir)),
        rise: Math.max(-1, Math.min(1, dy / dir)),
        delayMs: Math.round(SONAR.baseDelayMs + distance * SONAR.msPerUnit),
        gain: Math.round((1 / (1 + distance * 4)) * 1000) / 1000,
        hz: Math.round(SONAR.baseHz * 2 ** ((dy / dir) * 0.5) * (kind === "keypoint" ? 1.5 : 1)),
      };
    })
    .filter((e) => e.distance <= SONAR.reach)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, SONAR.maxEchoes);
}

const side = (e: Echo) => {
  const ud = e.rise > 0.38 ? "up" : e.rise < -0.38 ? "down" : "";
  const lr = e.pan > 0.38 ? "right" : e.pan < -0.38 ? "left" : "";
  return [ud, lr].filter(Boolean).join(" and ") || "here";
};

/** The words after the echoes, so the ping carries meaning without the sound. */
export function describeEchoes(echoes: readonly Echo[], names: Readonly<Record<string, string>> = {}): string {
  if (!echoes.length) return "Nothing nearby. Press O for an overview.";
  return `${echoes
    .map((e) => `${names[e.id] ?? (e.kind === "curve" ? `curve ${e.id}` : e.id)}, ${side(e)}, ${speakNumber(Math.round(e.distance * 100))} percent of the view away`)
    .join(". ")}.`;
}
