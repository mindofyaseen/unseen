import { parseTactileDoc, type TactileDoc } from "@unseen/tactile-schema";
import { circuitLandmarks, solveCircuit } from "./circuit";
import { repairTactileDoc } from "./repair";
import { verifyTactileDoc, type VerificationReport } from "./verify";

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

  // Replace function landmarks with the ones computed from the math.
  if (report.correctedLandmarks.length) {
    const fnIds = new Set(doc.elements.filter((e) => e.type === "function").map((e) => e.id));
    const keep = doc.landmarks.filter((lm) => !lm.on?.some((ref) => fnIds.has(ref)));
    doc = { ...doc, landmarks: [...keep, ...report.correctedLandmarks] };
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
