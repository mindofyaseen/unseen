import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { query } from "./db";
import { ApiError } from "./errors";
import { logLine } from "./log";

/**
 * Fixed-window limits for every public write and every paid call (Bedrock, Polly).
 *
 * Limits that protect money, storage or class codes are counted in public.usage_counters (server
 * only), so every server instance sees the same number. A limit that only stops a flood of cheap
 * requests is counted in memory (`inMemory`): it costs nothing, and each instance counts for itself.
 *
 * Limits per network are generous on purpose. A whole school often shares one address.
 */

export interface Limit {
  /** Name of the limited action, for example "challenge_run" or "ai_job". */
  bucket: string;
  /** Maximum events per window. */
  max: number;
  /** Window length in seconds. */
  windowSec: number;
  /** Counted by this server instance only. */
  inMemory?: true;
}

export const LIMITS = {
  /** Rounds of Find by sound per network: 30 students, 20 rounds each. */
  challengeRun: { bucket: "challenge_run", max: 600, windowSec: 3600 },
  /** Photo to Tactile jobs per visitor per day. Paid Bedrock calls, so tight (UNSEEN_AI_JOBS_PER_DAY overrides). */
  aiJob: { bucket: "ai_job", max: 10, windowSec: 86_400 },
  /** Presigned upload URLs per visitor. */
  upload: { bucket: "upload", max: 30, windowSec: 3600 },
  /** Homework submissions per network per hour: 30 students, 20 each. */
  submission: { bucket: "submission", max: 600, windowSec: 3600 },
  /** Homework opened by its code, per network. Also slows code guessing. */
  assignmentRead: { bucket: "assignment_read", max: 1200, windowSec: 3600, inMemory: true },
  /** Feedback notes per network per hour: a class of 30 can each send one, a script cannot flood it. */
  feedback: { bucket: "feedback", max: 40, windowSec: 3600 },
  /** Assignments a teacher creates per hour. */
  assignment: { bucket: "assignment", max: 60, windowSec: 3600 },
  /** Live classes a teacher starts per hour. */
  classCreate: { bucket: "class_create", max: 30, windowSec: 3600 },
  /** Teacher changes per minute (the client coalesces slider moves to at most 10 per second). */
  classChange: { bucket: "class_change", max: 700, windowSec: 60, inMemory: true },
  /** Live class codes tried per network per hour, right or wrong. This is what stops code guessing. */
  classJoin: { bucket: "class_join", max: 600, windowSec: 3600 },
  /** Signals and snapshot polls of joined students per network per minute (30 students polling every 2 s fit easily). */
  classStudent: { bucket: "class_student", max: 2400, windowSec: 60, inMemory: true },
  /** Tour requests per network per hour. Cached audio is cheap, so this mainly stops abuse. */
  tourRequest: { bucket: "tour_request", max: 240, windowSec: 3600 },
  /** Spoken page summaries and voice samples per network per hour: fixed texts, each made once. */
  fixedSpeech: { bucket: "fixed_speech", max: 1200, windowSec: 3600, inMemory: true },
  /** AI Tutor questions per network per hour. Paid Bedrock and guardrail calls; a class shares one network. */
  tutorQuestion: { bucket: "tutor_question", max: 300, windowSec: 3600 },
  /** Cloud studio coach turns per network per hour: paid Bedrock and guardrail calls; a class shares one network. */
  cloudCoach: { bucket: "cloud_coach", max: 300, windowSec: 3600 },
  /** Assistant turns per network per hour (ADR-028). Simple commands cost nothing; others make one or two model calls. */
  assistant: { bucket: "assistant", max: 600, windowSec: 3600 },
  /** Touch copy download beacons per network per hour (Impact Dashboard counts). */
  impactEvent: { bucket: "impact_event", max: 120, windowSec: 3600 },
  /** Maintenance (retention cleanup and tour pre-warm) runs on the first two health pings of each day. */
  maintenanceDaily: { bucket: "maintenance_daily", max: 2, windowSec: 86_400 },
  /** Privacy requests (data export, deletions) per signed-in teacher per hour. */
  privacyRequest: { bucket: "privacy_request", max: 30, windowSec: 3600 },
  /** Paid Polly requests per day for the whole app (about 300 characters each, so at most about $3 a day). */
  pollyDaily: { bucket: "polly_daily", max: 600, windowSec: 86_400 },
  /** Per teacher: study classes made (F40). */
  studyClassCreate: { bucket: "study_class_create", max: 30, windowSec: 3600 },
  /** Study class codes tried per network per hour. */
  studyJoin: { bucket: "study_join", max: 600, windowSec: 3600 },
  /** Practice answers graded per network per hour (F40). Grading is a small calculation, so a class can submit often. */
  practiceSubmit: { bucket: "practice_submit", max: 3000, windowSec: 3600, inMemory: true },
  /** Per teacher or per student token: class and progress reads and changes. */
  studyRead: { bucket: "study_read", max: 600, windowSec: 3600, inMemory: true },
  /** Per student token: test starts, answers and hand ins (ADR-034). */
  testAnswer: { bucket: "test_answer", max: 600, windowSec: 3600, inMemory: true },
} as const satisfies Record<string, Limit>;

/**
 * How many addresses the platform itself writes at the end of x-forwarded-for. Each proxy appends the
 * address that connected to it, so only that end is a fact: everything before it is what the caller sent.
 *
 * Too high lets a caller choose their own address. Too low puts every visitor under the address of one
 * proxy, and one busy class would lock out the rest. A plain request arrives with exactly these entries, so
 * `forwardedEntries` of GET /api/health shows the number: four on production, read on 2026-12-24 (five with
 * one address made up by the caller, seven with three), and the same on preview on 2026-12-28 (Unseen 2.0,
 * 5.3), so a CloudFront-Viewer-Address header is not needed. Look again when the hosting changes.
 */
const PROXY_ENTRIES = 4;

const forwarded = (headers: Headers) =>
  (headers.get("x-forwarded-for") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

export const forwardedEntries = (headers: Headers) => forwarded(headers).length;

/** One IPv6 customer owns a whole /64 network, so its first four groups are the visitor. */
function ipv6Network(ip: string): string {
  const [head = "", tail] = ip.toLowerCase().split("::");
  const left = head.split(":").filter(Boolean);
  const right = (tail ?? "").split(":").filter(Boolean);
  const gap = tail === undefined ? 0 : Math.max(0, 8 - left.length - right.length);
  const groups = [...left, ...Array<string>(gap).fill("0"), ...right];
  return `${groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}

/** The network a request came from, as the last trusted proxy saw it. Only used hashed, for limits. */
export function clientNetwork(headers: Headers): string {
  const list = forwarded(headers);
  const ip = list.at(-PROXY_ENTRIES) ?? list[0] ?? "unknown";
  const v4 = /(?:^|:)(\d{1,3}(?:\.\d{1,3}){3})$/.exec(ip)?.[1];
  return v4 ?? (ip.includes(":") ? ipv6Network(ip) : ip);
}

let fallbackSalt: string | undefined;

/** Without a secret salt a hash of an IPv4 address is quick to reverse, so there is no fixed default. */
function salt(): string {
  const set = process.env.UNSEEN_HASH_SALT;
  if (set) return set;
  if (!fallbackSalt) {
    fallbackSalt = randomBytes(24).toString("base64url");
    console.warn(logLine({ msg: "UNSEEN_HASH_SALT is not set: visitors get a new hash on every server instance" }));
  }
  return fallbackSalt;
}

/** Hash an identifier so raw addresses are never stored. */
export const subjectFor = (id: string) => "ip:" + createHash("sha256").update(salt()).update(id).digest("base64url").slice(0, 32);

/** Who a request without an account is counted under. */
export const visitor = (request: Request) => subjectFor(clientNetwork(request.headers));

export function windowStart(now: Date, windowSec: number): Date {
  const ms = windowSec * 1000;
  return new Date(Math.floor(now.getTime() / ms) * ms);
}

/** Count one event in the database and report whether it is allowed. */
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

const MAX_COUNTED = 20_000;
const counted = new Map<string, { count: number; window: number }>();

/** Count one event in this server instance's memory. The oldest entries leave when the map is full. */
function hitHere(subject: string, limit: Limit, now: Date): { allowed: boolean; count: number } {
  const key = `${limit.bucket}|${subject}`;
  const window = windowStart(now, limit.windowSec).getTime();
  const old = counted.get(key);
  const count = old?.window === window ? old.count + 1 : 1;
  if (!old && counted.size >= MAX_COUNTED) counted.delete(counted.keys().next().value!);
  counted.set(key, { count, window });
  return { allowed: count <= limit.max, count };
}

/** Counts one event and throws 429 `rate_limited`, with the seconds to wait, once the window is used up. */
export async function enforce(subject: string, limit: Limit, now = new Date()): Promise<void> {
  const { allowed, count } = limit.inMemory ? hitHere(subject, limit, now) : await hit(subject, limit, now);
  if (allowed) return;
  // One line for the first refusal of each visitor in each window (WA-F14): enough for a weekly count,
  // never a line per request in a flood. The visitor is not named.
  if (count === limit.max + 1) console.warn(logLine({ msg: "rate limited", bucket: limit.bucket, windowSec: limit.windowSec }));
  const end = windowStart(now, limit.windowSec).getTime() + limit.windowSec * 1000;
  throw new ApiError(429, "rate_limited", { retryAfter: Math.max(1, Math.ceil((end - now.getTime()) / 1000)) });
}

/** A limit with its maximum taken from an environment variable when that holds a positive integer. */
export function withEnvMax(limit: Limit, variable: string): Limit {
  const n = Number(process.env[variable]);
  return Number.isInteger(n) && n > 0 ? { ...limit, max: n } : limit;
}
