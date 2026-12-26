import { parseTactileDoc, type Landmark, type TactileDoc } from "@unseen/tactile-schema";
import { curvesOf, deriveFunctionLandmarks, joinPoints, judgedLandmarks, pointGroups } from "./analysis";
import { circuitLandmarks, solveCircuit } from "./circuit";
import { repairTactileDoc } from "./repair";
import { normalizedDistance } from "./sonify";
import { verifyTactileDoc, type VerificationReport } from "./verify";

/** A named point this close to a curve is meant to be on it, as homework counts a point as found. */
const ON_THE_CURVE = 0.03;

/** Points the page names on a curve, moved from where the model saw them to where they are: on a computed point, else on the curve. */
function placeNamed(points: readonly Landmark[], doc: TactileDoc): Landmark[] {
  const curves = curvesOf(doc);
  const computed = pointGroups(doc).flatMap((g) => g.points);
  return points.map((lm) => {
    const curve = curves.find((c) => lm.on?.includes(c.id));
    if (!curve) return lm;
    const far = (at: Landmark["at"]) => normalizedDistance(at, lm.at, doc.space);
    const candidates = computed.filter((c) => c.on!.includes(curve.id)).map((c) => c.at);
    const nearest = candidates.reduce<Landmark["at"] | null>((best, at) => (!best || far(at) < far(best) ? at : best), null);
    if (nearest && far(nearest) <= ON_THE_CURVE) return { ...lm, at: nearest };
    const y = curve.f(lm.at[0]);
    return Number.isFinite(y) && far([lm.at[0], y]) <= ON_THE_CURVE ? { ...lm, at: [lm.at[0], y] } : lm;
  });
}

/**
 * The deterministic part of Photo to Tactile, after a model has read the image: repair, verify,
 * then replace guessed landmarks with computed ones. Pure and free, so the live job pipeline and
 * the golden set evaluation (tools/eval) run exactly the same code.
 */
export function processTactileDoc(input: TactileDoc, options: { repair?: boolean } = {}): { doc: TactileDoc; report: VerificationReport } {
  // tools/eval turns repair off to measure what it adds.
  const repaired = options.repair === false ? { doc: input, actions: [] } : repairTactileDoc(input);
  const checked = parseTactileDoc(repaired.doc);
  let doc = checked.ok ? checked.doc : input;
  const report = verifyTactileDoc(doc);
  if (checked.ok) {
    for (const a of repaired.actions) {
      report.checks.push({ id: a.id, status: "pass", message: a.message });
      report.summary.pass++;
    }
  }

  // Curves: roots, turning points and crossings come from the math alone. What the page itself names stays.
  if (doc.elements.some((e) => e.type === "function")) {
    const guessed = new Set(judgedLandmarks(doc));
    const named = placeNamed(doc.landmarks.filter((lm) => !guessed.has(lm)), doc);
    doc = { ...doc, landmarks: joinPoints(named, deriveFunctionLandmarks(doc)) };
  }

  // Circuits: replace guessed node labels with exact voltages and currents from the solver.
  if (doc.elements.some((e) => e.type === "edge" && e.component && e.component !== "wire")) {
    const solution = solveCircuit(doc);
    if (solution.ok) {
      const ids = new Set(doc.elements.filter((e) => e.type === "node" || e.type === "edge").map((e) => e.id));
      const keep = doc.landmarks.filter((lm) => !lm.on?.some((ref) => ids.has(ref)) && lm.kind !== "node");
      doc = { ...doc, landmarks: [...keep, ...circuitLandmarks(doc, solution)] };
      report.checks.push({ id: "circuit.solved", status: "pass", message: "Voltages and currents were computed exactly from the circuit" });
      report.summary.pass++;
    } else {
      report.checks.push({ id: "circuit.solved", status: "warn", message: `Voltages could not be computed: ${solution.reason}` });
      report.summary.warn++;
    }
  }
  return { doc, report };
}
