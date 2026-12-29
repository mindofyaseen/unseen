import { beforeEach, describe, expect, it, vi } from "vitest";
import { presetById } from "@unseen/engine";

vi.mock("server-only", () => ({}));
const query = vi.fn();
vi.mock("./db", () => ({ query }));
const publish = vi.fn(async (...args: unknown[]) => void args);
vi.mock("./realtime", () => ({ publish, connectionFor: (channel: string) => ({ channel }) }));
const { drillClassroom, pointClassroom, readClass, submitFix } = await import("./classroom");

/** Outage drill (AWS Playground by Ear) on the Live Classroom. */
const { doc } = presetById("fixture-parabola")!;
const CHANNEL = "a".repeat(32);
const TEACHER = "b".repeat(32);
const DRILL = { drillId: "d1abc", scenarioId: "lambda-throttled", resolved: false, by: null };
const room = (pointer: object | null) => ({ id: "r1", code: "123456", channel: CHANNEL, teacher_channel: TEACHER, title: "T", doc, params: {}, version: 4, open: true, message: null, pointer, live: true });
const updates = () => query.mock.calls.filter(([sql]) => String(sql).includes("update public.classrooms"));

beforeEach(() => {
  query.mockReset();
  publish.mockClear();
});

describe("a teacher runs a drill", () => {
  it("keeps a new drill in the pointer column and tells the students, without a new version", async () => {
    query.mockResolvedValue({ rows: [{ channel: CHANNEL, version: 4, drill: DRILL }] });
    const answer = await drillClassroom("u1", "123456", { action: "trigger", drillId: "d1abc", scenarioId: "lambda-throttled" });
    expect(answer).toEqual({ version: 4, drill: DRILL });
    const [sql, values] = updates()[0]!;
    expect(sql).toMatch(/set pointer = coalesce\(pointer, jsonb_build_object\('at', '\[0,0\]'::jsonb, 'seq', 0\)\) \|\| jsonb_build_object\('drill', \$3::jsonb\)/);
    expect(sql).toMatch(/where code = \$1 and owner_id = \$2 and open and expires_at > now\(\)/);
    expect(sql).not.toMatch(/version = /);
    expect(values).toEqual(["123456", "u1", JSON.stringify(DRILL)]);
    expect(publish.mock.calls).toEqual([[CHANNEL, { type: "trigger_outage", version: 4, drillId: "d1abc", scenarioId: "lambda-throttled" }]]);
  });

  it("resolves only the open drill with that id and names who fixed it", async () => {
    query.mockResolvedValue({ rows: [{ channel: CHANNEL, version: 4, drill: { ...DRILL, resolved: true, by: "Ali" } }] });
    await drillClassroom("u1", "123456", { action: "resolve", drillId: "d1abc", by: "Ali" });
    const [sql, values] = updates()[0]!;
    expect(sql).toContain("pointer -> 'drill' ->> 'drillId' = ($3::jsonb) ->> 'drillId' and pointer -> 'drill' ->> 'resolved' = 'false'");
    expect(JSON.parse(values[2])).toMatchObject({ drillId: "d1abc", by: "Ali" });
    expect(publish.mock.calls).toEqual([[CHANNEL, { type: "outage_resolved", version: 4, drillId: "d1abc", by: "Ali" }]]);
  });

  it("answers 409 when the live class has no such open drill, and 404 when there is no live class", async () => {
    query.mockImplementation(async (sql: string) => ({ rows: sql.startsWith("update") ? [] : [{ "?column?": 1 }] }));
    await expect(drillClassroom("u1", "123456", { action: "resolve", drillId: "d1abc", by: null })).rejects.toMatchObject({ status: 409, code: "no_drill" });
    query.mockResolvedValue({ rows: [] });
    await expect(drillClassroom("u2", "123456", { action: "trigger", drillId: "d1abc", scenarioId: "x" })).rejects.toMatchObject({ status: 404 });
    expect(publish).not.toHaveBeenCalled();
  });

  it("keeps the drill when the teacher points", async () => {
    query.mockResolvedValue({ rows: [{ channel: CHANNEL, version: 4, seq: 1 }] });
    await pointClassroom("u1", "123456", [1, 2]);
    expect(updates()[0]![0]).toContain("set pointer = coalesce(pointer, '{}'::jsonb) || jsonb_build_object('at'");
  });
});

describe("students and the drill", () => {
  it("see the drill in the snapshot, and no point before the teacher points", async () => {
    query.mockImplementation(async (sql: string) => (sql.includes("usage_counters") ? { rows: [{ count: 1 }] } : { rows: [room({ at: [0, 0], seq: 0, drill: DRILL })] }));
    const snapshot = await readClass(new Request("https://x/", { headers: { cookie: `unseen_class=${CHANNEL}` } }), "123456");
    expect(snapshot.pointer).toBeNull();
    expect(snapshot.drill).toEqual(DRILL);
    query.mockImplementation(async (sql: string) => (sql.includes("usage_counters") ? { rows: [{ count: 1 }] } : { rows: [room({ at: [3, 4], seq: 2 })] }));
    const plain = await readClass(new Request("https://x/", { headers: { cookie: `unseen_class=${CHANNEL}` } }), "123456");
    expect(plain.pointer).toEqual({ at: [3, 4], seq: 2 });
    expect(plain).not.toHaveProperty("drill");
  });

  it("send a fix to the teacher's channel only, for the open drill only", async () => {
    await submitFix(room({ at: [0, 0], seq: 0, drill: DRILL }) as never, "Ali", { drillId: "d1abc", fix: { changes: ["Add a queue"] } });
    expect(publish).toHaveBeenCalledOnce();
    const [channel, event] = publish.mock.calls[0]! as [string, Record<string, unknown>];
    expect(channel).toBe(TEACHER);
    expect(event).toMatchObject({ type: "student_fix_submitted", name: "Ali", drillId: "d1abc", fix: { changes: ["Add a queue"] } });
    expect(Number.isSafeInteger(event.id)).toBe(true);
    expect(Number.isNaN(Date.parse(String(event.at)))).toBe(false);
    for (const pointer of [null, { at: [0, 0], seq: 0, drill: { ...DRILL, resolved: true } }, { at: [0, 0], seq: 0, drill: { ...DRILL, drillId: "other" } }])
      await expect(submitFix(room(pointer) as never, "Ali", { drillId: "d1abc", fix: { changes: ["x"] } })).rejects.toMatchObject({ status: 409 });
    expect(query).not.toHaveBeenCalled();
  });
});
