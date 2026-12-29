import { beforeEach, describe, expect, it, vi } from "vitest";

/** Outage drill routes (AWS Playground by Ear) with the real classroom service on a stand-in database. */
vi.mock("server-only", () => ({}));
const query = vi.fn();
vi.mock("@/server/db", () => ({ query, hasBackend: () => true }));
const requireUser = vi.fn();
vi.mock("@/server/auth", () => ({ currentUser: requireUser, requireUser, requireTeacher: requireUser }));
const publish = vi.fn(async (...args: unknown[]) => void args);
vi.mock("@/server/realtime", () => ({ publish, connectionFor: () => null }));

const CHANNEL = "a".repeat(32);
const TEACHER = "b".repeat(32);
const DRILL = { drillId: "d1abc", scenarioId: "lambda-throttled", resolved: false, by: null };

async function call(handler: unknown, body: unknown, headers: Record<string, string> = {}) {
  const request = new Request("https://unseen.example/api", { method: "POST", body: JSON.stringify(body), headers });
  const res = await (handler as (r: Request, c: never) => Promise<Response>)(request, { params: Promise.resolve({ code: "123456" }) } as never);
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : null) as Record<string, unknown> };
}
/** Answers rate limit counts with 1 and every other statement with these rows. */
const rows = (r: object[]) => query.mockImplementation(async (sql: string) => (sql.includes("usage_counters") ? { rows: [{ count: 1 }], rowCount: 1 } : { rows: r, rowCount: r.length }));

beforeEach(() => {
  process.env.UNSEEN_HASH_SALT = "test";
  query.mockReset();
  publish.mockClear();
  requireUser.mockReset().mockResolvedValue({ id: "u1" });
  rows([]);
});

describe("POST /api/classrooms/[code]/drill", () => {
  it("lets the class's teacher start a drill and tells the students", async () => {
    const { POST } = await import("./[code]/drill/route");
    rows([{ channel: CHANNEL, version: 4, drill: DRILL }]);
    const ok = await call(POST, { action: "trigger", drillId: "d1abc", scenarioId: "lambda-throttled" });
    expect(ok).toEqual({ status: 200, body: { version: 4, drill: DRILL } });
    expect(publish.mock.calls.map((c) => c.slice(0, 2))).toEqual([[CHANNEL, { type: "trigger_outage", version: 4, drillId: "d1abc", scenarioId: "lambda-throttled" }]]);
    const update = query.mock.calls.find((c) => String(c[0]).includes("update public.classrooms"))!;
    expect(update[1].slice(0, 2)).toEqual(["123456", "u1"]);
  });

  it("resolves a drill with the student who fixed it", async () => {
    const { POST } = await import("./[code]/drill/route");
    rows([{ channel: CHANNEL, version: 4, drill: { ...DRILL, resolved: true, by: "Ali" } }]);
    expect((await call(POST, { action: "resolve", drillId: "d1abc", by: "Ali" })).status).toBe(200);
    expect(publish.mock.calls[0]!.slice(0, 2)).toEqual([CHANNEL, { type: "outage_resolved", version: 4, drillId: "d1abc", by: "Ali" }]);
  });

  it("needs a signed in teacher and a good body", async () => {
    const { POST } = await import("./[code]/drill/route");
    const { ApiError } = await import("@/server/errors");
    requireUser.mockRejectedValueOnce(new ApiError(401, "unauthorized"));
    expect((await call(POST, { action: "trigger", drillId: "d1abc", scenarioId: "x" })).status).toBe(401);
    expect((await call(POST, { action: "trigger", drillId: "d1abc", scenarioId: "Not A Slug" })).status).toBe(400);
    expect((await call(POST, { action: "resolve", drillId: "d1abc" })).status).toBe(400);
    expect((await call(POST, { action: "trigger", drillId: "d1abc", scenarioId: "x" })).status).toBe(404); // not this teacher's live class
    expect(publish).not.toHaveBeenCalled();
  });
});

describe("POST /api/classrooms/[code]/signals with a fix", () => {
  const student = { cookie: `unseen_class=${CHANNEL}`, "x-forwarded-for": "203.0.113.9" };
  const room = (drill: object | null) => ({ id: "r1", code: "123456", channel: CHANNEL, teacher_channel: TEACHER, title: "T", doc: {}, params: {}, version: 4, open: true, message: null, pointer: drill ? { at: [0, 0], seq: 0, drill } : null, live: true });

  it("sends the fix to the teacher's channel as student_fix_submitted", async () => {
    const { POST } = await import("./[code]/signals/route");
    rows([room(DRILL)]);
    const ok = await call(POST, { name: "Ali", kind: "fix", drillId: "d1abc", fix: { changes: ["Raise the Lambda concurrency"] } }, student);
    expect(ok).toEqual({ status: 201, body: { ok: true } });
    expect(publish).toHaveBeenCalledOnce();
    expect(publish.mock.calls[0]![0]).toBe(TEACHER);
    expect(publish.mock.calls[0]![1]).toMatchObject({ type: "student_fix_submitted", name: "Ali", drillId: "d1abc", fix: { changes: ["Raise the Lambda concurrency"] } });
    expect(query.mock.calls.some((c) => String(c[0]).includes("classroom_signals"))).toBe(false);
  });

  it("refuses a bad fix, and a fix with no open drill", async () => {
    const { POST } = await import("./[code]/signals/route");
    rows([room(DRILL)]);
    for (const body of [
      { name: "Ali", kind: "fix", drillId: "d1abc", fix: { changes: [] } },
      { name: "Ali", kind: "fix", drillId: "d1abc", fix: { changes: Array(6).fill("x") } },
      { name: "Ali", kind: "fix", drillId: "d1abc", fix: { changes: ["x".repeat(121)] } },
      { name: "Ali", kind: "fix", drillId: "d1abc" },
      { name: "Ali", kind: "boom" },
    ])
      expect((await call(POST, body, student)).status, JSON.stringify(body)).toBe(400);
    rows([room({ ...DRILL, resolved: true })]);
    expect((await call(POST, { name: "Ali", kind: "fix", drillId: "d1abc", fix: { changes: ["x"] } }, student)).status).toBe(409);
    expect(publish).not.toHaveBeenCalled();
  });

  it("still takes the old signals", async () => {
    const { POST } = await import("./[code]/signals/route");
    query.mockImplementation(async (sql: string) =>
      sql.includes("usage_counters") ? { rows: [{ count: 1 }] } : sql.includes("insert into public.classroom_signals") ? { rows: [{ id: "7", created_at: new Date(0) }] } : { rows: [room(null)] });
    expect((await call(POST, { name: "Ali", kind: "help" }, student)).status).toBe(201);
    expect(publish.mock.calls[0]![1]).toMatchObject({ type: "signal", id: 7, kind: "help" });
  });
});
