import "server-only";
import { randomBytes, randomInt } from "node:crypto";
import type { TactileDoc } from "@unseen/tactile-schema";
import type { DrillCommand, StudentFix } from "@/core/v2/cloud/drill";
import type { ClassDrill, ClassEvent, ClassPointer, ClassSnapshot, CreateResponse, JoinResponse, SignalKind, StudentFixEvent, TeacherEvent } from "@/lib/classroomProtocol";
import { newDigitCode, withFreshCode } from "./codes";
import { query } from "./db";
import { ApiError, found } from "./errors";
import { LIMITS, enforce, visitor } from "./guard";
import { connectionFor, publish } from "./realtime";
import { checkedDoc } from "./shapes";

/**
 * Live Inclusive Classroom (F10). Postgres holds the state; AppSync Events pushes changes.
 * Queries run as amplify_admin (RLS does not filter them), so every function checks the caller.
 */

interface Room {
  id: string;
  code: string;
  channel: string;
  teacher_channel: string;
  title: string;
  doc: TactileDoc;
  params: Record<string, number>;
  version: number;
  open: boolean;
  message: string | null;
  /** The pointer column also keeps the outage drill under "drill". A seq of 0 means no point yet. */
  pointer: (ClassPointer & { drill?: ClassDrill }) | null;
}

const COLUMNS = "id, code, channel, teacher_channel, title, doc, params, version, open, message, pointer";
const LIVE = "open and expires_at > now()";

const snapshotOf = (r: Room): ClassSnapshot => ({
  code: r.code,
  title: r.title,
  doc: r.doc,
  params: r.params,
  version: r.version,
  open: r.open,
  message: r.message,
  pointer: r.pointer && r.pointer.seq > 0 ? { at: r.pointer.at, seq: r.pointer.seq } : null,
  ...(r.pointer?.drill ? { drill: r.pointer.drill } : {}),
});

const newChannel = () => randomBytes(16).toString("hex");

/** Ends every open class of a teacher and tells its students. Classes past their time end too, which frees their codes. */
export async function endClasses(ownerId: string): Promise<void> {
  const { rows } = await query<{ channel: string; version: number }>(
    "update public.classrooms set open = false, version = version + 1 where open and (owner_id = $1 or expires_at <= now()) returning channel, version",
    [ownerId],
  );
  await Promise.all(rows.map((r) => publish(r.channel, { type: "end", version: r.version })));
}

/** Starts a class. A teacher runs one at a time, so the ones still open end first. */
export async function createClassroom(ownerId: string, input: { title: string; doc: unknown }): Promise<CreateResponse> {
  const doc = JSON.stringify(checkedDoc(input.doc));
  await endClasses(ownerId);
  // Codes are unique among open classes, and there are a million of them.
  const room = await withFreshCode(newDigitCode, async (code) => {
    const { rows } = await query<Room>(
      `insert into public.classrooms (owner_id, code, channel, teacher_channel, title, doc) values ($1, $2, $3, $4, $5, $6) returning ${COLUMNS}`,
      [ownerId, code, newChannel(), newChannel(), input.title, doc],
    );
    return rows[0]!;
  });
  return { id: room.id, code: room.code, snapshot: snapshotOf(room), events: connectionFor(room.teacher_channel) };
}

/* ---------------------------------------------------------------- students */

const JOINED = "unseen_class";

/** The class this browser joined, kept where page scripts cannot read it. */
export const joinedCookie = (channel: string) => `${JOINED}=${channel}; Path=/api/classrooms; Max-Age=14400; HttpOnly; Secure; SameSite=Strict`;

const joinedChannel = (request: Request) => new RegExp(`(?:^|;\\s*)${JOINED}=([0-9a-f]{32})(?:;|$)`).exec(request.headers.get("cookie") ?? "")?.[1] ?? null;

/**
 * The open class a student's request names by its code. A browser that joined the class may ask as often
 * as it needs, also after the class ended. Any other request may be a guess at a code and counts as one,
 * so nobody can try codes at speed (WA-1).
 */
export async function openClass(request: Request, code: string): Promise<Room> {
  const who = visitor(request);
  await enforce(who, LIMITS.classStudent);
  const channel = joinedChannel(request);
  const { rows } = await query<Room & { live: boolean }>(
    `select ${COLUMNS}, (${LIVE}) as live from public.classrooms where code = $1 and ((${LIVE}) or channel = $2) order by live desc`,
    [code, channel],
  );
  if (!rows.some((r) => r.channel === channel)) await enforce(who, LIMITS.classJoin);
  return found(rows.find((r) => r.live));
}

export const readClass = async (request: Request, code: string): Promise<ClassSnapshot> => snapshotOf(await openClass(request, code));

/** A student joins with the code and a name. `channel` belongs in the browser's cookie. */
export async function joinClass(request: Request, code: string, name: string): Promise<{ channel: string; answer: JoinResponse }> {
  await enforce(visitor(request), LIMITS.classJoin);
  const { rows } = await query<Room>(`select ${COLUMNS} from public.classrooms where code = $1 and ${LIVE}`, [code]);
  const room = found(rows[0]);
  await signal(room, name, "joined");
  return { channel: room.channel, answer: { snapshot: snapshotOf(room), events: connectionFor(room.channel) } };
}

/** A student tells the teacher something: joined, found it, needs help or left. */
export async function signal(room: Room, name: string, kind: SignalKind): Promise<void> {
  const { rows } = await query<{ id: string; created_at: Date }>(
    "insert into public.classroom_signals (classroom_id, student_name, kind) values ($1, $2, $3) returning id, created_at",
    [room.id, name, kind],
  );
  const r = rows[0]!;
  await publish(room.teacher_channel, { type: "signal", id: Number(r.id), name, kind, at: r.created_at.toISOString() });
}

/* ---------------------------------------------------------------- the teacher */

export interface Change {
  params?: Record<string, number>;
  doc?: unknown;
  title?: string;
  message?: string;
  end?: true;
}

/** The one event that tells the students about a change. Several changes at once are a "doc": read everything again. */
function eventFor(change: Change, room: Pick<Room, "version" | "params">): ClassEvent {
  const { version } = room;
  if (change.end) return { type: "end", version };
  if (change.message !== undefined && !change.params && change.doc === undefined && !change.title) return { type: "message", version, text: change.message };
  if (change.params && change.message === undefined && change.doc === undefined && !change.title) return { type: "params", version, values: room.params };
  return { type: "doc", version };
}

/**
 * The teacher changes the class: one statement checks the owner, changes the class and counts its
 * version up, so two changes at the same time cannot undo each other or share a version. Then the
 * students are told. A slider should feel instant, so nothing else is read or written.
 *
 * Values are held to the range of their parameter, and a new diagram starts with its own values.
 * The answer carries the diagram only when the diagram or the title changed.
 */
export async function changeClassroom(ownerId: string, code: string, change: Change, lap: (name: string) => void = () => {}): Promise<Omit<ClassSnapshot, "doc"> & { doc?: TactileDoc }> {
  const doc = change.doc === undefined ? null : JSON.stringify(checkedDoc(change.doc));
  const { rows } = await query<Omit<Room, "doc"> & { doc: TactileDoc | null }>(
    `update public.classrooms c set
       doc = coalesce($3::jsonb, c.doc),
       title = coalesce($4::text, c.title),
       message = coalesce($5::text, c.message),
       params = case when $3::jsonb is null then c.params else '{}'::jsonb end || coalesce((
         select jsonb_object_agg(p.id, least(p.max, greatest(p.min, v.value::float8)))
           from jsonb_to_recordset(coalesce($3::jsonb, c.doc) -> 'params') as p (id text, min float8, max float8)
           join jsonb_each_text($6::jsonb) as v (id, value) on v.id = p.id), '{}'::jsonb),
       open = not $7::boolean,
       version = c.version + 1
     where c.code = $1 and c.owner_id = $2 and c.open and c.expires_at > now()
     returning id, code, channel, teacher_channel, title, params, version, open, message,
       case when $3::jsonb is not null or $4::text is not null then doc end as doc`,
    [code, ownerId, doc, change.title ?? null, change.message ?? null, JSON.stringify(change.params ?? {}), change.end ?? false],
  );
  lap("write");
  const room = rows[0];
  if (!room) {
    const { rows: ended } = await query("select 1 from public.classrooms where code = $1 and owner_id = $2 limit 1", [code, ownerId]);
    found(ended.length);
    throw new ApiError(409, "closed");
  }
  await publish(room.channel, eventFor(change, room), lap);
  const { doc: newDoc, ...rest } = room;
  return { code: rest.code, title: rest.title, params: rest.params, version: rest.version, open: rest.open, message: rest.message, ...(newDoc ? { doc: newDoc } : {}) };
}

/**
 * The laser pointer (Unseen 2.0, 1.10): the class's teacher points at a place in the diagram. The
 * point is kept on the class (only the last one, with a count), so a student who follows by polling
 * hears it too; students on realtime hear it at once. The version does not move on.
 */
export async function pointClassroom(ownerId: string, code: string, at: [number, number]): Promise<{ version: number; seq: number }> {
  const { rows } = await query<{ channel: string; version: number; seq: number }>(
    `update public.classrooms
        set pointer = coalesce(pointer, '{}'::jsonb) || jsonb_build_object('at', $3::jsonb, 'seq', coalesce((pointer ->> 'seq')::int, 0) + 1)
      where code = $1 and owner_id = $2 and ${LIVE}
      returning channel, version, (pointer ->> 'seq')::int as seq`,
    [code, ownerId, JSON.stringify(at)],
  );
  const room = found(rows[0]);
  await publish(room.channel, { type: "point", version: room.version, at, seq: room.seq });
  return { version: room.version, seq: room.seq };
}

/**
 * Outage drill (AWS Playground by Ear): the class's teacher starts or ends one. The drill is kept in
 * the pointer column under "drill" (no new column), so a student who polls hears it too. A new drill
 * replaces the last one. The version does not move on, as with the pointer.
 */
export async function drillClassroom(ownerId: string, code: string, command: DrillCommand): Promise<{ version: number; drill: ClassDrill }> {
  const start = command.action === "trigger";
  const drill: ClassDrill = start
    ? { drillId: command.drillId, scenarioId: command.scenarioId, resolved: false, by: null }
    : { drillId: command.drillId, scenarioId: "", resolved: true, by: command.by };
  // Two whole statements, not one put together at run time, so the migration test can check each.
  const args = [code, ownerId, JSON.stringify(drill)];
  const { rows } = start
    ? await query<{ channel: string; version: number; drill: ClassDrill }>(
        `update public.classrooms
            set pointer = coalesce(pointer, jsonb_build_object('at', '[0,0]'::jsonb, 'seq', 0)) || jsonb_build_object('drill', $3::jsonb)
          where code = $1 and owner_id = $2 and ${LIVE}
          returning channel, version, pointer -> 'drill' as drill`,
        args,
      )
    : await query<{ channel: string; version: number; drill: ClassDrill }>(
        `update public.classrooms
            set pointer = jsonb_set(pointer, '{drill}', (pointer -> 'drill') || jsonb_build_object('resolved', true, 'by', ($3::jsonb) -> 'by'))
          where code = $1 and owner_id = $2 and ${LIVE}
            and pointer -> 'drill' ->> 'drillId' = ($3::jsonb) ->> 'drillId' and pointer -> 'drill' ->> 'resolved' = 'false'
          returning channel, version, pointer -> 'drill' as drill`,
        args,
      );
  const room = rows[0];
  if (!room) {
    const { rows: live } = await query(`select 1 from public.classrooms where code = $1 and owner_id = $2 and ${LIVE} limit 1`, [code, ownerId]);
    found(live.length);
    throw new ApiError(409, "no_drill");
  }
  const event: ClassEvent = start
    ? { type: "trigger_outage", version: room.version, drillId: command.drillId, scenarioId: command.scenarioId }
    : { type: "outage_resolved", version: room.version, drillId: command.drillId, by: command.by };
  await publish(room.channel, event);
  return { version: room.version, drill: room.drill };
}

/**
 * A student sends a fix for the class's open drill; only the teacher hears it. Fixes are not stored
 * (the signals table holds four kinds), so the teacher's polling fallback does not list them.
 */
export async function submitFix(room: Room, name: string, { drillId, fix }: StudentFix): Promise<void> {
  const drill = room.pointer?.drill;
  if (!drill || drill.drillId !== drillId || drill.resolved) throw new ApiError(409, "no_drill");
  const event: StudentFixEvent = { type: "student_fix_submitted", id: randomInt(1, 2 ** 47), name, drillId, fix, at: new Date().toISOString() };
  await publish(room.teacher_channel, event);
}

/** What students told the teacher after a given signal, oldest first. For a teacher whose connection dropped. */
export async function signalsSince(ownerId: string, code: string, afterId: number): Promise<TeacherEvent[]> {
  const { rows } = await query<{ id: string | null; student_name: string; kind: SignalKind; created_at: Date }>(
    `select s.id, s.student_name, s.kind, s.created_at
       from (select id from public.classrooms where code = $1 and owner_id = $2 order by created_at desc limit 1) c
       left join public.classroom_signals s on s.classroom_id = c.id and s.id > $3
      order by s.id limit 200`,
    [code, ownerId, afterId],
  );
  found(rows.length);
  return rows.filter((r) => r.id !== null).map((r) => ({ type: "signal", id: Number(r.id), name: r.student_name, kind: r.kind, at: r.created_at.toISOString() }));
}

/** Privacy (ADR-023): deletes a class with every signal its students sent, and tells the students that it ended. */
export async function deleteClassroom(ownerId: string, code: string): Promise<number> {
  const { rows } = await query<{ channel: string; version: number; open: boolean }>(
    "delete from public.classrooms where code = $1 and owner_id = $2 returning channel, version, open",
    [code, ownerId],
  );
  await Promise.all(rows.filter((r) => r.open).map((r) => publish(r.channel, { type: "end", version: r.version + 1 })));
  return found(rows.length);
}
