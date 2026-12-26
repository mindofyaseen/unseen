import { beforeEach, describe, expect, it, vi } from "vitest";
import { presetById } from "@unseen/engine";

vi.mock("server-only", () => ({}));
const query = vi.fn();
vi.mock("./db", () => ({ query }));
const publish = vi.fn(async (...args: unknown[]) => void args);
vi.mock("./realtime", () => ({ publish, connectionFor: (channel: string) => ({ channel }) }));
const { changeClassroom, createClassroom, deleteClassroom, endClasses, joinClass, joinedCookie, readClass, signalsSince } = await import("./classroom");
const { LIMITS } = await import("./guard");

const { doc } = presetById("fixture-parabola")!;
const CHANNEL = "a".repeat(32);
const TEACHER = "b".repeat(32);
const room = (extra: object = {}) => ({ id: "r1", code: "123456", channel: CHANNEL, teacher_channel: TEACHER, title: "T", doc, params: { a: 1 }, version: 4, open: true, message: null, live: true, ...extra });
const visit = (cookie?: string) => new Request("https://x/", { headers: { "x-forwarded-for": "203.0.113.9, 10.0.0.1", ...(cookie ? { cookie } : {}) } });
/** Answers class lookups with these rows and counts the tries at a code. */
function rooms(rows: object[], tries = 1) {
  query.mockImplementation(async (sql: string) => (sql.includes("usage_counters") ? { rows: [{ count: tries }] } : { rows }));
}
const triesCounted = () => query.mock.calls.filter(([sql, v]) => sql.includes("usage_counters") && v[1] === LIMITS.classJoin.bucket).length;

beforeEach(() => {
  query.mockReset();
  publish.mockClear();
});

describe("a teacher changes a class", () => {
  it("changes it in one statement that checks the owner, the state and the time", async () => {
    query.mockResolvedValue({ rows: [{ ...room({ version: 5, params: { a: 2 } }), doc: null }] });
    const snapshot = await changeClassroom("u1", "123456", { params: { a: 99 } });
    expect(query).toHaveBeenCalledOnce();
    const [sql, values] = query.mock.calls[0]!;
    expect(sql).toMatch(/c\.owner_id = \$2 and c\.open and c\.expires_at > now\(\)/);
    expect(sql).toContain("version = c.version + 1");
    expect(sql).toContain("least(p.max, greatest(p.min, v.value::float8))");
    expect(values).toEqual(["123456", "u1", null, null, null, '{"a":99}', false]);
    // The version and the values in the event are the ones the database gave, after the write.
    expect(publish.mock.calls.map((c) => c.slice(0, 2))).toEqual([[CHANNEL, { type: "params", version: 5, values: { a: 2 } }]]);
    expect(snapshot).toEqual({ code: "123456", title: "T", params: { a: 2 }, version: 5, open: true, message: null });
  });

  it.each([
    [{ message: "Listen to the left" }, { type: "message", version: 5, text: "Listen to the left" }],
    [{ title: "New" }, { type: "doc", version: 5 }],
    [{ doc }, { type: "doc", version: 5 }],
    [{ params: { a: 1 }, message: "Hello" }, { type: "doc", version: 5 }],
    [{ message: "Goodbye", end: true as const }, { type: "end", version: 5 }],
  ])("tells the students about %o with one event", async (change, event) => {
    query.mockResolvedValue({ rows: [room({ version: 5 })] });
    await changeClassroom("u1", "123456", change);
    expect(publish).toHaveBeenCalledOnce();
    expect(publish.mock.calls[0]![1]).toEqual(event);
  });

  it("checks a new diagram before it touches the class", async () => {
    await expect(changeClassroom("u1", "123456", { doc: {} })).rejects.toMatchObject({ status: 400, code: "invalid_doc" });
    expect(query).not.toHaveBeenCalled();
  });

  it("tells an ended class from one that is not theirs", async () => {
    query.mockResolvedValueOnce({ rows: [] }).mockResolvedValueOnce({ rows: [{}] });
    await expect(changeClassroom("u1", "123456", { message: "x" })).rejects.toMatchObject({ status: 409, code: "closed" });
    query.mockResolvedValue({ rows: [] });
    await expect(changeClassroom("u2", "123456", { message: "x" })).rejects.toMatchObject({ status: 404 });
    expect(publish).not.toHaveBeenCalled();
  });

  it("starts a class only after the old ones ended for their students", async () => {
    query.mockResolvedValueOnce({ rows: [{ channel: "old1", version: 2 }, { channel: "old2", version: 9 }] }).mockResolvedValueOnce({ rows: [room({ version: 0 })] });
    const made = await createClassroom("u1", { title: "T", doc });
    expect(publish.mock.calls.map((c) => c.slice(0, 2))).toEqual([
      ["old1", { type: "end", version: 2 }],
      ["old2", { type: "end", version: 9 }],
    ]);
    // The teacher gets the channel the students' signals arrive on, and the students' channel stays out of the answer.
    expect(made.events).toEqual({ channel: TEACHER });
    expect(JSON.stringify(made)).not.toContain(CHANNEL);
  });

  it("deletes a class and tells only students who are still in it", async () => {
    query.mockResolvedValueOnce({ rows: [{ channel: CHANNEL, version: 3, open: true }, { channel: "ended", version: 1, open: false }] });
    expect(await deleteClassroom("u1", "123456")).toBe(2);
    expect(publish.mock.calls.map((c) => c.slice(0, 2))).toEqual([[CHANNEL, { type: "end", version: 4 }]]);
    query.mockResolvedValueOnce({ rows: [] });
    await expect(deleteClassroom("u2", "123456")).rejects.toMatchObject({ status: 404 });
  });

  it("reads the signals of its own class only", async () => {
    const at = new Date(0);
    query.mockResolvedValueOnce({ rows: [{ id: "7", student_name: "Sara", kind: "help", created_at: at }] });
    expect(await signalsSince("u1", "123456", 6)).toEqual([{ type: "signal", id: 7, name: "Sara", kind: "help", at: at.toISOString() }]);
    query.mockResolvedValueOnce({ rows: [{ id: null }] });
    expect(await signalsSince("u1", "123456", 7)).toEqual([]);
    query.mockResolvedValueOnce({ rows: [] });
    await expect(signalsSince("u2", "123456", 0)).rejects.toMatchObject({ status: 404 });
  });

  it("ends every open class of an account", async () => {
    query.mockResolvedValueOnce({ rows: [{ channel: CHANNEL, version: 8 }] });
    await endClasses("u1");
    expect(publish.mock.calls[0]!.slice(0, 2)).toEqual([CHANNEL, { type: "end", version: 8 }]);
  });
});

describe("a student and the class code (WA-1)", () => {
  it("joins, tells the teacher and gets a cookie that page scripts cannot read", async () => {
    rooms([room()]);
    query.mockImplementation(async (sql: string) => (sql.includes("usage_counters") ? { rows: [{ count: 1 }] } : sql.includes("classroom_signals") ? { rows: [{ id: "1", created_at: new Date(0) }] } : { rows: [room()] }));
    const { channel, answer } = await joinClass(visit(), "123456", "Sara");
    expect(answer.events).toEqual({ channel: CHANNEL });
    expect(JSON.stringify(answer)).not.toContain(TEACHER);
    expect(publish.mock.calls[0]).toEqual([TEACHER, { type: "signal", id: 1, name: "Sara", kind: "joined", at: new Date(0).toISOString() }]);
    expect(joinedCookie(channel)).toMatch(new RegExp(`^unseen_class=${CHANNEL}; .*HttpOnly; Secure; SameSite=Strict$`));
    expect(triesCounted()).toBe(1);
  });

  it("lets a browser that joined poll freely", async () => {
    rooms([room()]);
    expect((await readClass(visit(`x=1; unseen_class=${CHANNEL}`), "123456")).version).toBe(4);
    expect(triesCounted()).toBe(0);
  });

  it("counts every other request as a try at a code, right or wrong", async () => {
    rooms([room()]);
    await readClass(visit(), "123456");
    await readClass(visit(`unseen_class=${"c".repeat(32)}`), "123456");
    rooms([]);
    await expect(readClass(visit(`unseen_class=${"c".repeat(32)}`), "111111")).rejects.toMatchObject({ status: 404 });
    expect(triesCounted()).toBe(3);
    rooms([room()], LIMITS.classJoin.max + 1);
    await expect(readClass(visit(), "123456")).rejects.toMatchObject({ status: 429 });
  });

  it("still says 404, not 429, to a student whose class ended", async () => {
    rooms([room({ live: false, open: false })], LIMITS.classJoin.max + 1);
    await expect(readClass(visit(`unseen_class=${CHANNEL}`), "123456")).rejects.toMatchObject({ status: 404, code: "not_found" });
    expect(triesCounted()).toBe(0);
  });
});
