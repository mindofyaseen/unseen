import {
  breatheWhatIf,
  briefingBreaths,
  BUILDS,
  CRISES,
  demoFix,
  emptyGraph,
  evaluateFix,
  solveStep,
  studentStart,
  type BreathComparison,
  type CloudGraph,
  type FixResult,
} from "@/core/v2/cloud";
import { partName, PLAY_TRAFFIC } from "@/features/v2/cloud/plan";

/** A finished Level 1 build, made by solving each of its steps in turn. */
export function builtPlan(buildId: string): CloudGraph {
  const build = BUILDS.find((b) => b.id === buildId);
  if (!build) throw new Error(`There is no build called ${buildId}.`);
  return build.steps.reduce((g, _, i) => solveStep(build, i, g), emptyGraph());
}

/**
 * The cloud stop: the simple API with a database, before and after a cache beside the worker.
 * The static website is not used here because its plan already has a cache in front (the content
 * delivery network), so there is no clear before and after to hear.
 */
export function cacheComparison(): BreathComparison {
  const plan = builtPlan("simple-api");
  const r = breatheWhatIf(plan, PLAY_TRAFFIC, {
    kind: "addNode",
    node: { id: "memo", service: "elasticache" },
    edges: [{ from: "worker", to: "memo" }],
  });
  if (!r.ok) throw new Error(r.plainSummary.join(" "));
  return r.comparison;
}

/** The drill stop: the first crisis, its briefing and the plan the student starts from. */
export const DRILL = CRISES[0]!;
export const drillBriefing = (): string[] => briefingBreaths(DRILL).flat();
export const drillParts = (): string[] => studentStart(DRILL).nodes.map(partName);
export const drillFixSay = (): string => DRILL.fixes[0]!.say;

/** Applies the crisis's own demo fix and checks it the way a class drill would. */
export function runDrillFix(): FixResult {
  return evaluateFix(DRILL, demoFix(DRILL, DRILL.fixes[0]!));
}
