import { CRISES, briefingBreaths } from "@/core/v2/cloud/crises";
import {
  drillEventsFromSnapshot,
  studentDrillLine,
  studentDrillReducer,
  type StudentDrillState,
} from "@/core/v2/cloud/drill";
import type { ClassEvent, ClassSnapshot } from "@/lib/classroomProtocol";

/**
 * The student's side of the live outage drill, as pure helpers so the join page stays small and
 * the logic is tested without a browser.
 */

/** At most 5 changes of at most 120 characters, as the signals route accepts. */
export const FIX_LINES = 5;
export const FIX_LINE_MAX = 120;

/** Drill events change the state and what to say, the briefing after a start. Other events and repeats say nothing. */
export function stepStudentDrill(
  state: StudentDrillState,
  events: readonly ClassEvent[],
  at: number,
  me?: string,
): { state: StudentDrillState; lines: string[] } {
  const lines: string[] = [];
  let now = state;
  for (const e of events) {
    if (e.type !== "trigger_outage" && e.type !== "outage_resolved") continue;
    const next = studentDrillReducer(now, e, at);
    if (next === now) continue;
    now = next;
    const line = studentDrillLine(e, me);
    if (line) lines.push(line);
    // Audio carries the drill alone: the briefing is said as well as shown.
    if (e.type === "trigger_outage") lines.push(...(crisisBriefing(e.scenarioId)?.breaths ?? []));
  }
  return { state: now, lines };
}

/** A poll's snapshot as drill events, then stepped like live events. */
export const stepFromSnapshot = (
  state: StudentDrillState,
  snapshot: Pick<ClassSnapshot, "drill" | "version">,
  at: number,
  me?: string,
) => stepStudentDrill(state, drillEventsFromSnapshot(state, snapshot), at, me);

/** The crisis's title and briefing, one string a breath, or null for an id this build does not know. */
export function crisisBriefing(scenarioId: string): { title: string; breaths: string[] } | null {
  const crisis = CRISES.find((c) => c.id === scenarioId);
  if (!crisis) return null;
  return { title: crisis.title, breaths: briefingBreaths(crisis).map((b) => b.join(" ")) };
}

/** The change lines to send: trimmed, empty ones dropped, at most 5 of at most 120 characters. */
export function cleanChanges(lines: readonly string[]): string[] {
  return lines
    .map((l) => l.replace(/\s+/g, " ").trim().slice(0, FIX_LINE_MAX).trim())
    .filter(Boolean)
    .slice(0, FIX_LINES);
}

/** The body for POST /api/classrooms/[code]/signals with a fix. */
export const fixBody = (name: string, drillId: string, changes: string[]) => ({
  name,
  kind: "fix" as const,
  drillId,
  fix: { changes },
});
