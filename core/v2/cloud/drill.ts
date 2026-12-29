import { z } from "zod";
import type { ClassDrill, ClassEvent, ClassSnapshot, TeacherChannelEvent } from "@/lib/classroomProtocol";

/**
 * Live outage drill for the AWS Playground by Ear, on top of the Live Classroom.
 * The teacher breaks a scenario for the whole class, students send fixes and the teacher calls it fixed.
 * The reducers are pure: every time comes in as a number of milliseconds, they never read the clock.
 */

/** A short id the teacher's browser makes for one drill. */
export const DrillId = z.string().regex(/^[A-Za-z0-9_-]{4,32}$/);
/** A short slug that names a scenario, for example "lambda-throttled". */
export const ScenarioId = z.string().max(48).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
/** The student who fixed it, as the class knows them, or nobody. */
export const ResolvedBy = z.string().trim().min(1).max(80).nullable();

export const FixSummary = z.string().trim().min(1).max(120);
export const DrillFixBody = z.strictObject({ changes: z.array(FixSummary).min(1).max(5) });

/** What the teacher sends to start or end a drill. */
export const DrillCommand = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("trigger"), drillId: DrillId, scenarioId: ScenarioId }),
  z.strictObject({ action: z.literal("resolve"), drillId: DrillId, by: ResolvedBy }),
]);
export type DrillCommand = z.infer<typeof DrillCommand>;

/** What a student sends with a fix. The name travels with it, as with every student signal. */
export const StudentFix = z.strictObject({ drillId: DrillId, fix: DrillFixBody });
export type StudentFix = z.infer<typeof StudentFix>;

/** A scenario slug read aloud: "lambda-throttled" is said "lambda throttled". */
export const scenarioName = (scenarioId: string) => scenarioId.replace(/-/g, " ");

/* ---------------------------------------------------------------- students */

export interface StudentDrillState {
  drill: ClassDrill | null;
  startedAt: number | null;
  resolvedAt: number | null;
  /** True once this student sent a fix for the current drill. */
  submitted: boolean;
}

export const studentDrillStart: StudentDrillState = { drill: null, startedAt: null, resolvedAt: null, submitted: false };

/** A student's view of the drill. Events for another drill, and events that arrive twice, change nothing. */
export function studentDrillReducer(state: StudentDrillState, event: ClassEvent, at: number): StudentDrillState {
  if (event.type === "trigger_outage") {
    if (state.drill?.drillId === event.drillId) return state;
    return { drill: { drillId: event.drillId, scenarioId: event.scenarioId, resolved: false, by: null }, startedAt: at, resolvedAt: null, submitted: false };
  }
  if (event.type === "outage_resolved") {
    if (!state.drill || state.drill.drillId !== event.drillId || state.drill.resolved) return state;
    return { ...state, drill: { ...state.drill, resolved: true, by: event.by }, resolvedAt: at };
  }
  if (event.type === "end") return state.drill && !state.drill.resolved ? studentDrillStart : state;
  return state;
}

/** The student sent a fix for this drill. */
export const fixSent = (state: StudentDrillState, drillId: string): StudentDrillState =>
  state.drill?.drillId === drillId && !state.drill.resolved ? { ...state, submitted: true } : state;

/** A student who follows by polling reads the drill from the snapshot, which turns into the same events. */
export function drillEventsFromSnapshot(state: StudentDrillState, snapshot: Pick<ClassSnapshot, "drill" | "version">): ClassEvent[] {
  const d = snapshot.drill;
  if (!d) return [];
  const out: ClassEvent[] = [];
  if (state.drill?.drillId !== d.drillId) out.push({ type: "trigger_outage", version: snapshot.version, drillId: d.drillId, scenarioId: d.scenarioId });
  if (d.resolved) out.push({ type: "outage_resolved", version: snapshot.version, drillId: d.drillId, by: d.by });
  return out;
}

/** What a student hears. Calm and at most two sentences. */
export function studentDrillLine(event: ClassEvent, me?: string): string | null {
  if (event.type === "trigger_outage") return `Practice outage: ${scenarioName(event.scenarioId)}. Listen to the diagram and find what broke.`;
  if (event.type === "outage_resolved") {
    if (!event.by) return "The outage is fixed. Well done, everyone.";
    return event.by === me ? "The outage is fixed with your change. Well done." : `The outage is fixed. ${event.by} found the fix.`;
  }
  return null;
}

/* ---------------------------------------------------------------- the teacher */

export interface DrillSubmission {
  name: string;
  changes: string[];
  at: number;
}

export interface TeacherDrillState {
  drill: ClassDrill | null;
  startedAt: number | null;
  submissions: DrillSubmission[];
  firstFix: DrillSubmission | null;
  resolvedAt: number | null;
  /** Milliseconds from the start to the fix, once it is fixed. */
  timeToResolve: number | null;
}

export const teacherDrillStart: TeacherDrillState = { drill: null, startedAt: null, submissions: [], firstFix: null, resolvedAt: null, timeToResolve: null };

/** What the teacher's view hears: its own drill events and the students' fixes. */
export type TeacherDrillEvent = Extract<ClassEvent, { type: "trigger_outage" | "outage_resolved" }> | TeacherChannelEvent;

/** A student who sends again replaces their earlier fix; the first fix stays the first. */
export function teacherDrillReducer(state: TeacherDrillState, event: TeacherDrillEvent, at: number): TeacherDrillState {
  if (event.type === "trigger_outage") {
    if (state.drill?.drillId === event.drillId) return state;
    return { ...teacherDrillStart, drill: { drillId: event.drillId, scenarioId: event.scenarioId, resolved: false, by: null }, startedAt: at };
  }
  const d = state.drill;
  if (!d || d.resolved || event.type === "signal" || event.drillId !== d.drillId) return state;
  if (event.type === "outage_resolved") {
    const timeToResolve = state.startedAt === null ? null : Math.max(0, at - state.startedAt);
    return { ...state, drill: { ...d, resolved: true, by: event.by }, resolvedAt: at, timeToResolve };
  }
  const entry: DrillSubmission = { name: event.name, changes: event.fix.changes, at };
  return {
    ...state,
    submissions: [...state.submissions.filter((s) => s.name !== event.name), entry],
    firstFix: state.firstFix ?? entry,
  };
}

/** Seconds said in words: "45 seconds" or "2 minutes 5 seconds". */
export function spokenDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  const sec = `${s} ${s === 1 ? "second" : "seconds"}`;
  return m === 0 ? sec : `${m} ${m === 1 ? "minute" : "minutes"}${s ? ` ${sec}` : ""}`;
}

/** What the teacher hears, from the state after the event. Calm and at most two sentences. */
export function teacherDrillLine(event: TeacherDrillEvent, state: TeacherDrillState): string | null {
  if (event.type === "trigger_outage") return `Practice outage started: ${scenarioName(event.scenarioId)}. Fixes from students will arrive here.`;
  if (event.type === "outage_resolved") {
    const took = state.timeToResolve === null ? "" : ` It took ${spokenDuration(state.timeToResolve)}.`;
    return `${event.by ? `${event.by} fixed the outage.` : "The outage is closed."}${took}`;
  }
  if (event.type === "student_fix_submitted") {
    const first = state.firstFix?.name === event.name && state.submissions.length === 1 ? " This is the first fix." : "";
    return `${event.name} sent a fix: ${event.fix.changes[0]!.replace(/[.!?]+$/, "")}.${first}`;
  }
  return null;
}
