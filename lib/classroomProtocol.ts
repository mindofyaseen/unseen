import type { TactileDoc } from "@unseen/tactile-schema";

/**
 * Live Classroom wire contract (F10), shared by the server routes and the browser client.
 * Students listen on /class/<channel>; the teacher listens on /class/<teacherChannel>.
 */

/** Events on the students' channel. */
export type ClassEvent =
  | { type: "params"; version: number; values: Record<string, number> }
  | { type: "doc"; version: number }
  | { type: "message"; version: number; text: string }
  | { type: "end"; version: number }
  /** Unseen 2.0 laser pointer (1.10): the teacher points at a place. It does not move the version on. */
  | { type: "point"; version: number; at: [number, number]; seq: number }
  /** Outage drill (AWS Playground by Ear): the teacher breaks a scenario for the whole class. Keeps the version. */
  | { type: "trigger_outage"; version: number; drillId: string; scenarioId: string }
  /** Outage drill: the teacher calls the outage fixed, naming the student who fixed it or nobody. */
  | { type: "outage_resolved"; version: number; drillId: string; by: string | null };

/** Events on the teacher's channel. */
export type TeacherEvent = { type: "signal"; id: number; name: string; kind: SignalKind; at: string };

/** Outage drill: a student sends a fix. It is not stored, so the teacher's polling fallback does not list it. */
export type StudentFixEvent = { type: "student_fix_submitted"; id: number; name: string; drillId: string; fix: DrillFix; at: string };

/** Everything the teacher's channel may carry. Older clients that know only TeacherEvent skip the rest. */
export type TeacherChannelEvent = TeacherEvent | StudentFixEvent;

/** A student's fix for an outage drill: short spoken summaries of the changes, at most 5. */
export interface DrillFix {
  changes: string[];
}

/** The class's outage drill, kept so a student who follows by polling hears it too. */
export interface ClassDrill {
  drillId: string;
  scenarioId: string;
  resolved: boolean;
  by: string | null;
}

export type SignalKind = "joined" | "found" | "help" | "left";

/** What anyone holding the code may read: the current state. Also the polling fallback. */
export interface ClassSnapshot {
  code: string;
  title: string;
  doc: TactileDoc;
  params: Record<string, number>;
  version: number;
  open: boolean;
  /** Last teacher message, so a student who joins or reconnects late still hears it. */
  message: string | null;
  /** Unseen 2.0 laser pointer (1.10): the teacher's last point; seq counts them. */
  pointer?: ClassPointer | null;
  /** Outage drill (AWS Playground by Ear): the last drill of the class, if any. */
  drill?: ClassDrill | null;
}

export interface ClassPointer {
  at: [number, number];
  seq: number;
}

export interface EventsConnection {
  httpDomain: string;
  realtimeDomain: string;
  apiKey: string;
  /** Full channel path, for example /class/0123...ef. */
  channel: string;
}

export interface JoinResponse {
  snapshot: ClassSnapshot;
  /** Null when realtime is not configured; the client then polls the snapshot. */
  events: EventsConnection | null;
}

export interface CreateResponse {
  id: string;
  code: string;
  snapshot: ClassSnapshot;
  /** The teacher's own signal channel. */
  events: EventsConnection | null;
}

export const isClassCode = (s: string) => /^[0-9]{6}$/.test(s);
