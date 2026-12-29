import { CRISES } from "@/core/v2/cloud/crises";
import {
  DrillId,
  teacherDrillLine,
  teacherDrillReducer,
  type TeacherDrillEvent,
  type TeacherDrillState,
} from "@/core/v2/cloud/drill";
import type {
  StudentFixEvent,
  TeacherChannelEvent,
} from "@/lib/classroomProtocol";

/**
 * The teacher's side of the live outage drill, as pure helpers so the live section stays small and
 * the logic is tested without a browser.
 */

/** The crises a teacher can start, by id and title, in the catalog's order. */
export const CRISIS_OPTIONS = CRISES.map((c) => ({ id: c.id, title: c.title }));

/** A fresh drill id: "d", the time and a random part in base 36. Always fits `DrillId`. */
export function newDrillId(now = Date.now(), random = Math.random): string {
  const id = `d${now.toString(36)}${Math.floor(random() * 36 ** 6)
    .toString(36)
    .padStart(6, "0")}`.slice(0, 32);
  return DrillId.parse(id);
}

/** A student's fix, which the signal cards must not show. */
export const isFixEvent = (e: TeacherChannelEvent): e is StudentFixEvent =>
  e.type === "student_fix_submitted";

/** One event on the teacher's view: the next state and what to say, or null when nothing changed. */
export function stepTeacherDrill(
  state: TeacherDrillState,
  event: TeacherDrillEvent,
  at: number,
): { state: TeacherDrillState; line: string | null } {
  const next = teacherDrillReducer(state, event, at);
  if (next === state) return { state, line: null };
  return { state: next, line: teacherDrillLine(event, next) };
}

/** The value of the "Fixed by" choice that means nobody. */
export const NOBODY = "";

/** Who may be named as the fixer: the students who sent a fix, first fix first. */
export function resolverNames(state: TeacherDrillState): string[] {
  const first = state.firstFix?.name;
  const names = state.submissions.map((s) => s.name);
  return first ? [first, ...names.filter((n) => n !== first)] : names;
}

/** The body for POST /api/classrooms/[code]/drill. */
export const triggerBody = (drillId: string, scenarioId: string) => ({
  action: "trigger" as const,
  drillId,
  scenarioId,
});
export const resolveBody = (drillId: string, by: string) => ({
  action: "resolve" as const,
  drillId,
  by: by === NOBODY ? null : by,
});
