import "server-only";
import { createHash } from "node:crypto";
import { query } from "./db";

/**
 * Fixed-window rate limits backed by public.usage_counters (server-only table).
 * Used for every public write and every paid call (Bedrock, Polly).
 */

export interface Limit {
  /** Name of the limited action, for example "challenge_run" or "ai_extract". */
  bucket: string;
  /** Maximum events per window. */
  max: number;
  /** Window length in seconds. */
  windowSec: number;
}

export const LIMITS = {
  challengeRun: { bucket: "challenge_run", max: 60, windowSec: 3600 },
  /** Photo to Tactile jobs per visitor per day. Paid Bedrock calls, so tight (UNSEEN_AI_JOBS_PER_DAY overrides). */
  aiJob: { bucket: "ai_job", max: 10, windowSec: 86_400 },
  /** Presigned upload URLs per visitor. */
  upload: { bucket: "upload", max: 30, windowSec: 3600 },
  /** Homework submissions per student device per hour. */
  submission: { bucket: "submission", max: 30, windowSec: 3600 },
  /** Assignments a teacher creates per hour. */
  assignment: { bucket: "assignment", max: 60, windowSec: 3600 },
  /** Live classes a teacher starts per hour. */
  classCreate: { bucket: "class_create", max: 30, windowSec: 3600 },
  /** Teacher changes per minute (the client coalesces slider moves to at most 10 per second). */
  classChange: { bucket: "class_change", max: 700, windowSec: 60 },
  /** Joins per network per hour. Generous because a whole school often shares one IP. Also slows code guessing. */
  classJoin: { bucket: "class_join", max: 600, windowSec: 3600 },
  /** Student signals and snapshot polls per network per minute (30 students polling every 2 s fit easily). */
  classStudent: { bucket: "class_student", max: 2400, windowSec: 60 },
  /** Tour requests per network per hour. Cached audio is cheap, so this mainly stops abuse. */
  tourRequest: { bucket: "tour_request", max: 240, windowSec: 3600 },
  /** AI Tutor questions per network per hour. Paid Bedrock and guardrail calls; a class shares one network. */
  tutorQuestion: { bucket: "tutor_question", max: 300, windowSec: 3600 },
  /** Free form voice commands per network per hour (one small Nova call each; most phrases never reach the server). */
  voiceIntent: { bucket: "voice_intent", max: 600, windowSec: 3600 },
  /** Assistant turns per network per hour (ADR-028). Simple commands cost nothing; others make one or two model calls. */
  assistant: { bucket: "assistant", max: 600, windowSec: 3600 },
  /** Touch copy download beacons per network per hour (Impact Dashboard counts). */
  impactEvent: { bucket: "impact_event", max: 120, windowSec: 3600 },
  /** Maintenance (retention cleanup and tour pre-warm) runs on the first two health pings of each day. */
  maintenanceDaily: { bucket: "maintenance_daily", max: 2, windowSec: 86_400 },
  /** Privacy requests (data export, deletions) per signed-in teacher per hour. */
  privacyRequest: { bucket: "privacy_request", max: 30, windowSec: 3600 },
  /** New Polly syntheses per day for the whole app (about 300 characters each, so at most about $3 a day). */
  pollyDaily: { bucket: "polly_daily", max: 600, windowSec: 86_400 },
  /** Per teacher: study classes made (F40). */
  studyClassCreate: { bucket: "study_class_create", max: 30, windowSec: 3600 },
  /** Per IP: students joining study classes. A whole school can share one IP. */
  studyJoin: { bucket: "study_join", max: 600, windowSec: 3600 },
  /** Per IP: practice answers graded (F40). A class shares one IP, each student submits often. */
  practiceSubmit: { bucket: "practice_submit", max: 3000, windowSec: 3600 },
  /** Per teacher or per student token: class and progress reads and changes. */
  studyRead: { bucket: "study_read", max: 600, windowSec: 3600 },
  /** Per student token: test starts, answers and hand ins (ADR-034). */
  testAnswer: { bucket: "test_answer", max: 600, windowSec: 3600 },
} as const satisfies Record<string, Limit>;

/** Best-effort client IP from the proxy chain. Only used, hashed, for rate limiting. */
export function clientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return headers.get("x-real-ip") ?? "unknown";
}

/** Hash an identifier so raw IPs are never stored. */
export function subjectFor(id: string): string {
  const salt = process.env.UNSEEN_HASH_SALT ?? "unseen-default-salt";
  return "ip:" + createHash("sha256").update(salt).update(id).digest("base64url").slice(0, 32);
}

export function windowStart(now: Date, windowSec: number): Date {
  const ms = windowSec * 1000;
  return new Date(Math.floor(now.getTime() / ms) * ms);
}

/** Count one event and report whether it is allowed. */
export async function hit(subject: string, limit: Limit, now = new Date()): Promise<{ allowed: boolean; count: number }> {
  const { rows } = await query<{ count: number }>(
    `insert into public.usage_counters (subject, bucket, window_start, count)
     values ($1, $2, $3, 1)
     on conflict (subject, bucket, window_start) do update set count = public.usage_counters.count + 1
     returning count`,
    [subject, limit.bucket, windowStart(now, limit.windowSec)],
  );
  const count = rows[0]?.count ?? limit.max + 1;
  return { allowed: count <= limit.max, count };
}

/** A limit with its maximum taken from an environment variable when that holds a positive integer. */
export function withEnvMax(limit: Limit, variable: string): Limit {
  const n = Number(process.env[variable]);
  return Number.isInteger(n) && n > 0 ? { ...limit, max: n } : limit;
}
