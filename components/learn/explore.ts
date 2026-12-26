import type { TactileDoc } from "@unseen/tactile-schema";
import {
  compareKeyPoints,
  engineAt,
  keyPointName,
  leadKeyPoint,
} from "../../scenes/lab/plot";
import { num } from "../lab/format";

/** Values the learner can try: a step that lands on the slider's grid and stays in its range. */
function tryValue(p: TactileDoc["params"][number]): number | null {
  const span = p.max - p.min;
  if (!(span > 0)) return null;
  const step = p.step > 0 ? p.step : span / 100;
  const delta = Math.max(step, Math.round(span / 4 / step) * step);
  const up = p.value + delta;
  const down = p.value - delta;
  const pick = up <= p.max ? up : down >= p.min ? down : null;
  return pick === null ? null : Number(pick.toFixed(6));
}

/**
 * One change to try in the topic's Lab, built from the diagram itself (Design Plan, "Explore the
 * idea"): change a value and listen at the key point it moves. The parabola lesson reads "Try this:
 * change c from -4 to -1, then listen at the lowest point. What changes, its x or its height?".
 * Without values it suggests visiting the key points. Null when the diagram offers neither.
 */
export function exploreSuggestion(doc: TactileDoc): string | null {
  const values = Object.fromEntries(doc.params.map((p) => [p.id, p.value]));
  const before = engineAt(doc, values).landmarks;
  for (const p of doc.params) {
    const t = tryValue(p);
    if (t === null) continue;
    const after = engineAt(doc, { ...values, [p.id]: t }).landmarks;
    const lead = compareKeyPoints(before, after, doc.space)[0];
    if (!lead) continue;
    const name = keyPointName(lead.kind).toLowerCase();
    const question =
      Math.abs(lead.dx) < 1e-9
        ? "What changes, its x or its height?"
        : Math.abs(lead.dy) < 1e-9
          ? "What changes, its height or its x?"
          : "How far does it move, across and up?";
    return `Try this: change ${p.label} from ${num(p.value)} to ${num(t)}, then listen at the ${name}. ${question}`;
  }
  const first = leadKeyPoint(before);
  if (first)
    return `Try this: press Next key point and listen to each one, starting at the ${keyPointName(first.kind).toLowerCase()}. Which is highest?`;
  return null;
}
