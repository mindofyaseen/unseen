import { beforeAll, describe, expect, it, vi } from "vitest";
import { TOPICS } from "@unseen/curriculum";
import { presetById } from "@unseen/engine";
import type { TactileDoc } from "@unseen/tactile-schema";

/**
 * The services on a real Postgres with every migration applied: what the statements do, not only that
 * they fit. It needs a new, empty database and is skipped without one:
 *
 *   TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres npx vitest run server/postgres.test.ts
 *
 * The address may also be the file URL of a PGlite module, which is a Postgres inside this process.
 */
const ADDRESS = process.env.TEST_DATABASE_URL ?? "";

interface Db {
  run(sql: string): Promise<unknown>;
  query(sql: string, values?: unknown[]): Promise<{ rows: Record<string, unknown>[]; rowCount?: number | null; affectedRows?: number }>;
}
let db: Db;

vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({
  hasBackend: () => true,
  query: async (sql: string, values: unknown[] = []) => {
    const r = await db.query(sql, values);
    return { rows: r.rows, rowCount: r.rowCount ?? r.affectedRows ?? 0 };
  },
}));
const publish = vi.fn(async (...args: unknown[]) => void args);
vi.mock("./realtime", () => ({ publish, connectionFor: () => null }));
const readImage = vi.fn(async () => ({ bytes: new Uint8Array([1]), format: "png", sha256: "f".repeat(64) }));
vi.mock("./media", async (orig) => ({ ...(await orig<typeof import("./media")>()), readImage, deleteImages: vi.fn() }));
const deleteUser = vi.fn();
vi.mock("@aws-amplifygen3/auth-js/server", () => ({ createServerAdmin: () => ({ deleteUser }) }));
const usage = { model: "qwen.qwen3-vl-235b-a22b", inputTokens: 100, outputTokens: 50, costMicros: 900 };
vi.mock("./ai/extract", () => ({ extractTactileDoc: async ({ id }: { id: string }) => ({ ok: true, doc: { ...doc, id }, usage, attempts: 1 }) }));
vi.mock("./ai/crosscheck", async (orig) => ({ ...(await orig<typeof import("./ai/crosscheck")>()), crosscheck: async () => ({ ok: true, result: { agreement: 1, mismatches: [], reviewer: "nova" }, usage: { ...usage, model: "nova", costMicros: 100 } }) }));
vi.mock("./ai/guardrail", () => ({ guardrailConfig: () => ({ id: "g", version: "1" }), guardInput: async (text: string) => ({ intervened: false, blocked: false, text, reasons: [] }) }));

const doc: TactileDoc = { ...presetById("fixture-parabola")!.doc };
doc.meta = { ...doc.meta, confidence: "high" };
const slider = doc.params[0]!;
const visit = (headers: Record<string, string> = {}) => new Request("https://x/", { headers: { "x-forwarded-for": "203.0.113.9, 10.0.0.1", ...headers } });
const one = async (sql: string, values: unknown[] = []) => (await db.query(sql, values)).rows[0]!;

describe.skipIf(!ADDRESS)("the services on Postgres", () => {
  beforeAll(async () => {
    process.env.AMPLIFY_BACKEND_URL = "https://b.example";
    process.env.UNSEEN_HASH_SALT = "test";
    if (ADDRESS.startsWith("file:")) {
      const { PGlite } = (await import(/* @vite-ignore */ ADDRESS)) as { PGlite: { create(): Promise<{ exec(sql: string): Promise<unknown>; query: Db["query"] }> } };
      const lite = await PGlite.create();
      db = { run: (sql) => lite.exec(sql), query: (sql, values) => lite.query(sql, values) };
    } else {
      const { default: pg } = await import("pg");
      const client = new pg.Client({ connectionString: ADDRESS });
      await client.connect();
      db = { run: (sql) => client.query(sql), query: (sql, values) => client.query(sql, values) };
    }
    const migrations = "../infra/tests/migrations.mjs";
    const { checkMigrations } = (await import(/* @vite-ignore */ migrations)) as { checkMigrations(db: Db): Promise<unknown> };
    await checkMigrations(db);
    for (const id of ["t1", "t2"]) {
      await db.query(`insert into auth."user" (id) values ($1)`, [id]);
      await db.query(`insert into public.teachers (user_id, display_name) values ($1, $1)`, [id]);
    }
  }, 60_000);

  it("a live class: every change counts once, stays in its range and tells the students", async () => {
    const live = await import("./classroom");
    const { code, id } = await live.createClassroom("t1", { title: "First", doc });
    expect(code).toMatch(/^\d{6}$/);

    // Two sliders moved at the same moment: neither change undoes the other.
    const other = doc.params[1]!;
    await Promise.all([live.changeClassroom("t1", code, { params: { [slider.id]: 1e9, nope: 1 } }), live.changeClassroom("t1", code, { params: { [other.id]: other.min } })]);
    const snapshot = await live.readClass(visit(), code);
    expect(snapshot).toMatchObject({ version: 2, params: { [slider.id]: slider.max, [other.id]: other.min } });
    expect(publish.mock.calls.map((c) => (c[1] as { version: number }).version).toSorted()).toEqual([1, 2]);

    // A new diagram starts with its own values, and only then the answer carries it.
    expect(await live.changeClassroom("t1", code, { message: "Listen" })).not.toHaveProperty("doc");
    const changed = await live.changeClassroom("t1", code, { doc: { ...doc, id: "second" }, title: "Second" });
    expect(changed).toMatchObject({ version: 4, title: "Second", params: {}, message: "Listen", doc: { id: "second" } });

    const { channel } = await live.joinClass(visit(), code, "Sara");
    await live.signal(await live.openClass(visit(), code), "Sara", "help");
    const signals = await live.signalsSince("t1", code, 0);
    expect(signals.map((s) => s.kind)).toEqual(["joined", "help"]);
    expect(await live.signalsSince("t1", code, signals[1]!.id)).toEqual([]);
    await expect(live.signalsSince("t2", code, 0)).rejects.toMatchObject({ status: 404 });
    await expect(live.changeClassroom("t2", code, { end: true })).rejects.toMatchObject({ status: 404 });

    // Another class of the same teacher ends this one.
    publish.mockClear();
    await live.createClassroom("t1", { title: "Third", doc });
    expect(publish.mock.calls[0]!.slice(0, 2)).toEqual([channel, { type: "end", version: 5 }]);
    await expect(live.changeClassroom("t1", code, { message: "x" })).rejects.toMatchObject({ status: 409, code: "closed" });
    await expect(live.readClass(visit({ cookie: `unseen_class=${channel}` }), code)).rejects.toMatchObject({ status: 404 });
    const tries = await one(`select sum(count)::int as n from public.usage_counters where bucket = 'class_join'`);
    // Reading without the cookie, joining and signalling without it. The poll with the cookie is no try.
    expect(tries.n).toBe(3);

    expect(await live.deleteClassroom("t1", code)).toBe(1);
    expect((await one(`select count(*)::int as n from public.classroom_signals where classroom_id = $1`, [id])).n).toBe(0);
  });

  it("an expired class is closed for everybody", async () => {
    const live = await import("./classroom");
    const { code } = await live.createClassroom("t2", { title: "Old", doc });
    await db.query(`update public.classrooms set expires_at = now() - interval '1 minute' where code = $1 and owner_id = 't2'`, [code]);
    await expect(live.readClass(visit(), code)).rejects.toMatchObject({ status: 404 });
    await expect(live.joinClass(visit(), code, "Sara")).rejects.toMatchObject({ status: 404 });
    await expect(live.changeClassroom("t2", code, { message: "x" })).rejects.toMatchObject({ status: 409 });
  });

  it("a study class: results keep the best, a visit is written once an hour, a test counts each task once", async () => {
    const study = await import("./study");
    const exams = await import("./exams");
    const code = await study.createStudyClass("t1", "Physics");
    const { token, studentId } = await study.joinStudyClass(code, "Sara");
    const me = visit({ "x-student-token": token });
    const seen = async () => (await one(`select last_seen_at from public.study_students where id = $1`, [studentId])).last_seen_at as Date;
    const first = await seen();
    expect(await study.studentOf(me)).toEqual({ id: studentId, firstName: "Sara", classTitle: "Physics" });
    expect(await seen()).toEqual(first);
    await db.query(`update public.study_students set last_seen_at = now() - interval '2 hours' where id = $1`, [studentId]);
    await study.studentOf(me);
    expect((await seen()).getTime()).toBeGreaterThan(Date.now() - 60_000);

    const topic = TOPICS[0]!;
    const [a, b] = [topic.practice[0]!, topic.practice[1]!];
    const answer = { cursor: [0, 0] as [number, number], marks: [], params: {}, edges: [] };
    const input = { topicId: topic.id, practiceId: a.id, answer, hintsUsed: 1, studentId };
    await study.submitPractice(input);
    expect((await study.submitPractice(input))!.saved).toMatchObject({ attempts: 2, hints: 2, bestUnaided: 0 });
    expect((await study.classMastery("t1", code))!.students[0]!.topics[0]!.topicId).toBe(topic.id);
    expect(await study.classMastery("t2", code)).toBeNull();

    const test = await exams.createTest("t1", code, { title: "T", practiceIds: [a.id, b.id], minutes: 10, extraPct: 50 });
    await expect(exams.answerTest(studentId, test, a.id, answer)).rejects.toMatchObject({ code: "not_started" });
    expect((await exams.startTest(studentId, test)).test.msLeft).toBeGreaterThan(14 * 60_000);
    expect((await exams.answerTest(studentId, test, a.id, answer)).answered).toBe(1);
    expect((await exams.answerTest(studentId, test, a.id, answer)).answered).toBe(1);
    expect((await exams.answerTest(studentId, test, b.id, answer)).answered).toBe(2);
    expect((await exams.finishTest(studentId, test)).summary).toMatchObject({ answered: 2, of: 2 });
    await expect(exams.answerTest(studentId, test, a.id, answer)).rejects.toMatchObject({ code: "finished" });
    expect((await exams.listTests("t1", code))[0]).toMatchObject({ started: 1, finished: 1 });
  });

  it("homework: handed in, graded, and deleted by a name in any case", async () => {
    const homework = await import("./homework");
    const task = { kind: "mark_points" as const, prompt: "Mark it.", target: { points: [[2, -1]] } };
    const { code } = await homework.createAssignment("t1", { title: "H", doc, task });
    const input = { answer: { cursor: [2, -1] as [number, number], marks: [[2, -1]] as [number, number][], params: {}, edges: [] }, actions: [], durationMs: 10 };
    for (const studentName of ["Sara", " sara ", "Omar"]) await homework.submitHomework(code, { ...input, studentName });
    expect(await homework.deleteSubmissions("t1", code, { studentName: "SARA" })).toBe(2);
    await expect(homework.deleteSubmissions("t2", code, { studentName: "Omar" })).rejects.toMatchObject({ status: 404 });
  });

  it("a photo job: from the picture to the result, with its cost, for its owner", async () => {
    const jobs = await import("./ai/jobs");
    const { id } = await jobs.createJob({ requester: "ip:x", ownerId: "t1", imageKey: "uploads/a" });
    expect((await jobs.runExtract(id)).status).toBe("extracted");
    const done = await jobs.runCheck(id);
    expect(done).toMatchObject({ status: "done", models: [usage.model, "nova"], error: null });
    expect(Number(done.cost_micros)).toBe(1000);
    // The same photo again: the stored result, no cost.
    const again = await jobs.createJob({ requester: "ip:x", ownerId: null, imageKey: "uploads/b" });
    const reused = await jobs.runExtract(again.id);
    expect(reused.status).toBe(done.confidence === "high" ? "done" : "extracted");
    // A fault that passes puts the job back.
    const third = await jobs.createJob({ requester: "ip:x", ownerId: null, imageKey: "uploads/c", hint: "other" });
    readImage.mockRejectedValueOnce(Object.assign(new Error("reset"), { code: "ECONNRESET" }));
    await expect(jobs.runExtract(third.id)).rejects.toMatchObject({ code: "model_busy_retry" });
    expect((await jobs.getJob(third.id))!.status).toBe("created");
  });

  it("the AI budget: adds up, ends at its limit and stops at once with one row", async () => {
    const { budgetAvailable, spend } = await import("./ai/budget");
    process.env.UNSEEN_AI_DAILY_BUDGET_USD = "0.001";
    await spend(400, false);
    expect(await budgetAvailable()).toBe(true);
    await spend(600, true);
    expect(await budgetAvailable()).toBe(false);
    delete process.env.UNSEEN_AI_DAILY_BUDGET_USD;
    expect(await budgetAvailable()).toBe(true);
    await db.query(`insert into public.usage_counters (subject, bucket, window_start) values ('global', 'ai_stop', 'infinity')`);
    expect(await budgetAvailable()).toBe(false);
    await db.query(`select public.cleanup_expired()`);
    expect(await budgetAvailable()).toBe(false);
    await db.query(`delete from public.usage_counters where bucket = 'ai_stop'`);
    expect(await budgetAvailable()).toBe(true);
  });

  it("the totals: what happened stays counted after its rows are gone", async () => {
    const { challengeStats, recordChallengeRun } = await import("./challenge");
    const { countImpact, impactStats } = await import("./impact");
    const before = await challengeStats();
    for (const score of [100, 50]) await recordChallengeRun({ diagramId: "a", targetKind: "vertex", errorRatio: 0, score, durationMs: 1, usedHaptics: false, inputKind: "keyboard" });
    expect(await challengeStats()).toMatchObject({ runs: before.runs + 2, perfectRuns: before.perfectRuns + 1 });
    await countImpact("touch_copy_stl");
    await db.query(`delete from public.challenge_runs`);
    await db.query(`delete from public.submissions`);
    const stats = await impactStats();
    expect(stats.since).toMatch(/^\d{4}-\d\d-\d\d$/);
    expect(stats.challenge.runs).toBe(before.runs + 2);
    expect(stats.teaching.submissions).toBeGreaterThanOrEqual(3);
    expect(stats.teaching.studentsJoined).toBeGreaterThanOrEqual(1);
    expect(stats.touchCopies.stl).toBeGreaterThanOrEqual(1);
    expect(stats.diagrams.photoConverted).toBeGreaterThanOrEqual(1);
    // The tutor's 400 are in the cost of AI, and not in the cost of a photo.
    expect(stats.cost.aiMicros).toBeGreaterThanOrEqual(1400);
    expect(stats.activity).toHaveLength(14);
    expect(stats.activity.at(-1)).toEqual({ day: new Date().toISOString().slice(0, 10), count: expect.any(Number) });
    expect(stats.activity.at(-1)!.count).toBeGreaterThanOrEqual(5);
  });

  it("an account: exported whole, then gone with everything it owns", async () => {
    const { deleteAccount, exportMyData } = await import("./privacy");
    const data = await exportMyData("t1");
    expect(data).toMatchObject({ teacher: { display_name: "t1" }, studyStudents: [{ first_name: "Sara" }] });
    for (const part of ["assignments", "classrooms", "photoJobs", "studyClasses", "studyMastery", "studyTests", "studyTestAttempts", "studyTestAnswers"] as const) expect(data[part].length, part).toBeGreaterThan(0);
    deleteUser.mockImplementation(async ({ userId }: { userId: string }) => {
      await db.query(`delete from auth."user" where id = $1`, [userId]);
      return { error: null };
    });
    await deleteAccount("t1");
    const left = await exportMyData("t1");
    for (const [part, rows] of Object.entries(left)) if (part !== "exportedAt") expect(rows ?? [], part).toEqual([]);
    expect((await one(`select count(*)::int as n from public.teachers where user_id = 't2'`)).n).toBe(1);
  });
});
