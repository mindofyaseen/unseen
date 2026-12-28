import { curvesOf } from "@unseen/engine";
import type { TactileDoc } from "@unseen/tactile-schema";

/**
 * What a vertex is, said when you reach it: "the lowest point" or "the highest point". A newcomer who
 * does not know the word "vertex" still recognizes it (persona simulator, 2026-12-28). Empty when the
 * point is not a vertex of a curve or the curve does not turn there.
 */
export function vertexMeaning(
  doc: TactileDoc,
  point: { kind: string; at?: readonly number[] },
  values: Readonly<Record<string, number>> = {},
  lang: "en" | "ur" = "en",
): string {
  if (point.kind !== "vertex" || !point.at || point.at.length < 2) return "";
  const x = point.at[0]!;
  const y = point.at[1]!;
  for (const c of curvesOf(doc, values)) {
    if (x < c.a || x > c.b) continue;
    const h = (c.b - c.a) / 200;
    const left = c.f(x - h);
    const right = c.f(x + h);
    if (!Number.isFinite(left) || !Number.isFinite(right) || Math.abs(c.f(x) - y) > (c.b - c.a) / 50) continue;
    if (left > y && right > y) return lang === "ur" ? "یہ گراف کا سب سے نچلا نقطہ ہے۔" : "This is the lowest point of the curve.";
    if (left < y && right < y) return lang === "ur" ? "یہ گراف کا سب سے اونچا نقطہ ہے۔" : "This is the highest point of the curve.";
  }
  return "";
}
