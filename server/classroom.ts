import "server-only";
import { randomBytes, randomInt } from "node:crypto";
import { verifyTactileDoc } from "@unseen/engine";
import { parseTactileDoc, type TactileDoc } from "@unseen/tactile-schema";
import type { ClassEvent, ClassSnapshot, EventsConnection, SignalKind, TeacherEvent } from "@/lib/classroomProtocol";
import { query } from "./db";
import { channelPath, eventsConfig, publish } from "./realtime";

/**
 * Live Inclusive Classroom (F10). Postgres holds the state; AppSync Events pushes changes.
 * Queries run as amplify_admin (RLS does not filter them), so every function checks the caller.
 */

const newChannel = () => randomBytes(16).toString("hex");
const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

interface Row {
  id: string;
  owner_id: string;
  code: string;
  channel: string;
  teacher_channel: string;
  title: string;
  doc: TactileDoc;
  params: Record<string, number>;
  version: number;
  open: boolean;
  message: string | null;
}

const COLUMNS = "id, owner_id, code, channel, teacher_channel, title, doc, params, version, open, message";

export const snapshotOf = (r: Row): ClassSnapshot => ({
  code: r.code,
  title: r.title,
  doc: r.doc,
  params: r.params,
  version: r.version,
  open: r.open,
  message: r.message,
});

export function connectionFor(channel: string): EventsConnection | null {
  const cfg = eventsConfig();
  return cfg ? { ...cfg, channel: channelPath(channel) } : null;
}

export type Result<T> = { ok: true; value: T } | { ok: false; status: number; error: string };

function checkDoc(input: unknown): Result<TactileDoc> {
  const parsed = parseTactileDoc(input);
  if (!parsed.ok) return { ok: false, status: 400, error: "invalid_doc" };
  if (verifyTactileDoc(parsed.doc).summary.fail > 0) return { ok: false, status: 400, error: "doc_fails_verification" };
  return { ok: true, value: parsed.doc };
}

export async function createClassroom(ownerId: string, input: { title: string; doc: unknown }): Promise<Result<Row>> {
  const { rows: teacher } = await query("select 1 from public.teachers where user_id = $1", [ownerId]);
  if (teacher.length === 0) return { ok: false, status: 403, error: "teacher_profile_required" };
  const doc = checkDoc(input.doc);
  if (!doc.ok) return doc;
  // A teacher runs one live class at a time: starting a new one closes the old ones.
  await closeExpired();
  const { rows: old } = await query<{ channel: string; version: number }>(
    "update public.classrooms set open = false, version = version + 1 where owner_id = $1 and open returning channel, version",
    [ownerId],
  );
  for (const o of old) await publish(o.channel, [{ type: "end", version: o.version } satisfies ClassEvent]);
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      const { rows } = await query<Row>(
        `insert into public.classrooms (owner_id, code, channel, teacher_channel, title, doc) values ($1, $2, $3, $4, $5, $6) returning ${COLUMNS}`,
        [ownerId, newCode(), newChannel(), newChannel(), input.title, JSON.stringify(doc.value)],
      );
      return { ok: true, value: rows[0]! };
    } catch (error) {
      if ((error as { code?: string }).code !== "23505") throw error; // code taken by an open class: try another
    }
  }
  return { ok: false, status: 503, error: "code_collision" };
}

/** Classes left open past their expiry are closed, which frees their codes. */
async function closeExpired() {
  await query("update public.classrooms set open = false where open and expires_at < now()");
}

/** The open class with this code, or null. */
export async function classroomByCode(code: string): Promise<Row | null> {
  const { rows } = await query<Row>(`select ${COLUMNS} from public.classrooms where code = $1 and open and expires_at > now()`, [code]);
  return rows[0] ?? null;
}

/** The newest class with this code that the teacher owns, open or not. */
async function ownedByCode(ownerId: string, code: string): Promise<Row | null> {
  const { rows } = await query<Row>(
    `select ${COLUMNS} from public.classrooms where code = $1 and owner_id = $2 order by created_at desc limit 1`,
    [code, ownerId],
  );
  return rows[0] ?? null;
}

export interface Change {
  params?: Record<string, number>;
  doc?: unknown;
  title?: string;
  message?: string;
  end?: boolean;
}

/** The teacher changes the class. Saves first (the snapshot is the truth), then publishes. */
/**
 * Apply a teacher's change. Latency matters (a slider should feel instant), so:
 * the rate limit check (`gate`) runs alongside the class lookup, and the snapshot write runs
 * alongside the publish instead of before it. If the write fails after the publish, the teacher
 * gets an error, and the class heals on the next change (a repeated version is ignored once).
 */
export async function changeClassroom(
  ownerId: string,
  code: string,
  change: Change,
  gate: Promise<boolean> = Promise.resolve(true),
  lap: (name: string) => void = () => {},
): Promise<Result<ClassSnapshot>> {
  const [room, allowed] = await Promise.all([ownedByCode(ownerId, code), gate]);
  lap("lookup");
  if (!allowed) return { ok: false, status: 429, error: "rate_limited" };
  if (!room) return { ok: false, status: 404, error: "not_found" };
  if (!room.open) return { ok: false, status: 409, error: "closed" };

  let doc = room.doc;
  let params = room.params;
  let title = room.title;
  let message = room.message;
  const events: ClassEvent[] = [];
  let version = room.version + 1;

  if (change.doc !== undefined) {
    const checked = checkDoc(change.doc);
    if (!checked.ok) return checked;
    doc = checked.value;
    params = {};
    if (change.title) title = change.title;
    events.push({ type: "doc", version });
  }
  if (change.params) {
    const next = { ...params };
    for (const [id, value] of Object.entries(change.params)) {
      const p = doc.params.find((x) => x.id === id);
      if (!p || !Number.isFinite(value)) return { ok: false, status: 400, error: `unknown_param:${id}` };
      next[id] = Math.min(p.max, Math.max(p.min, value));
    }
    params = next;
    events.push({ type: "params", version, values: next });
  }
  if (change.message !== undefined) {
    message = change.message;
    events.push({ type: "message", version, text: change.message });
  }
  if (change.end) events.push({ type: "end", version });
  if (events.length === 0) version = room.version;

  await Promise.all([
    query(
      "update public.classrooms set doc = $2, params = $3, title = $4, message = $5, version = $6, open = $7 where id = $1",
      [room.id, JSON.stringify(doc), JSON.stringify(params), title, message, version, !change.end],
    ).then(() => lap("write")),
    publish(room.channel, events, lap).then(() => lap("publish")),
  ]);
  return { ok: true, value: { ...snapshotOf(room), doc, params, title, message, version, open: !change.end } };
}

/** A student signals the teacher (joined, found it, needs help, left). */
export async function signal(room: Row, name: string, kind: SignalKind): Promise<void> {
  const { rows } = await query<{ id: string; created_at: Date }>(
    "insert into public.classroom_signals (classroom_id, student_name, kind) values ($1, $2, $3) returning id, created_at",
    [room.id, name, kind],
  );
  const r = rows[0]!;
  await publish(room.teacher_channel, [{ type: "signal", id: Number(r.id), name, kind, at: r.created_at.toISOString() } satisfies TeacherEvent]);
}

/** Polling fallback for the teacher: signals after a given id. */
export async function signalsSince(ownerId: string, code: string, afterId: number): Promise<Result<TeacherEvent[]>> {
  const room = await ownedByCode(ownerId, code);
  if (!room) return { ok: false, status: 404, error: "not_found" };
  const { rows } = await query<{ id: string; student_name: string; kind: SignalKind; created_at: Date }>(
    "select id, student_name, kind, created_at from public.classroom_signals where classroom_id = $1 and id > $2 order by id limit 200",
    [room.id, afterId],
  );
  return {
    ok: true,
    value: rows.map((r) => ({ type: "signal", id: Number(r.id), name: r.student_name, kind: r.kind, at: r.created_at.toISOString() })),
  };
}
