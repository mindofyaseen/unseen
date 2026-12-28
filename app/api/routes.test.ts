import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { TOPICS } from "@unseen/curriculum";

/**
 * The routes with their real services on a stand-in database: what a browser sends, and what it gets.
 * What each service does is tested next to it, under server/.
 */
vi.mock("server-only", () => ({}));
const query = vi.fn();
vi.mock("@/server/db", () => ({
  query,
  hasBackend: () => !!process.env.AMPLIFY_BACKEND_URL,
}));
const currentUser = vi.fn();
vi.mock("@/server/auth", () => ({
  currentUser,
  requireUser: currentUser,
  requireTeacher: currentUser,
}));
const speakUrl = vi.fn();
vi.mock("@/server/speech", async (orig) => ({
  ...(await orig<typeof import("@/server/speech")>()),
  speakUrl,
}));

const ID = "0b6f2c1e-1111-4222-8333-444455556666";
const KEY = `uploads/2026-12-23/${ID}.png`;
const down = Object.assign(new Error("down"), { code: "ECONNREFUSED" });
const answer = { cursor: [0, 0], marks: [], params: {}, edges: [] };
const topic = TOPICS[0]!;

type Handler = (request: Request, context?: never) => Promise<Response>;
/** Sends a request to a route and reads the answer. */
async function call(
  handler: unknown,
  body?: unknown,
  params: Record<string, string> = {},
  headers: Record<string, string> = {},
) {
  const request = new Request("https://unseen.example/api", {
    method: body === undefined ? "GET" : "POST",
    body: body === undefined ? undefined : JSON.stringify(body),
    headers,
  });
  const context = { params: Promise.resolve(params) } as never;
  const res = await (handler as Handler)(request, context);
  const text = await res.text();
  return {
    status: res.status,
    headers: res.headers,
    body: (text ? JSON.parse(text) : null) as Record<string, unknown>,
  };
}

beforeEach(() => {
  process.env.AMPLIFY_BACKEND_URL = "https://b.example";
  process.env.UNSEEN_HASH_SALT = "test";
  query.mockReset().mockResolvedValue({ rows: [{ count: 1 }], rowCount: 1 });
  currentUser.mockReset().mockResolvedValue({ id: "u1" });
  speakUrl.mockReset().mockResolvedValue({ url: "https://s3/a.mp3" });
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("homework routes", () => {
  it("take the code in any case, also to delete an answer", async () => {
    const { DELETE } =
      await import("./assignments/[code]/submissions/route");
    query.mockImplementation(async (sql: string) =>
      sql.startsWith("select id from public.assignments")
        ? { rows: [{ id: "a1" }] }
        : { rows: [{ count: 1 }], rowCount: 1 },
    );
    const r = await call(DELETE, { id: ID }, { code: "abc234" });
    expect(r).toMatchObject({ status: 200, body: { deleted: 1 } });
    expect(query.mock.calls.at(-2)![1]).toEqual(["ABC234", "u1"]);
    expect(
      await call(DELETE, { id: ID, studentName: "x" }, { code: "abc234" }),
    ).toMatchObject({ status: 400, body: { error: "invalid_body" } });
  });

  it("answer 404 to a code that cannot exist, without asking the database", async () => {
    const { GET } = await import("./assignments/[code]/route");
    query.mockClear();
    expect(await call(GET, undefined, { code: "0000" })).toMatchObject({
      status: 404,
      body: { error: "not_found" },
    });
    expect(query).not.toHaveBeenCalled();
  });

  it("say unavailable, and when to come back, while the database is away", async () => {
    const { GET } = await import("./assignments/[code]/route");
    query.mockRejectedValue(down);
    const r = await call(GET, undefined, { code: "ABC234" });
    expect(r).toMatchObject({ status: 503, body: { error: "unavailable" } });
    expect(r.headers.get("retry-after")).toBe("5");
  });
});

describe("practice route", () => {
  const params = { topic: topic.id, practice: topic.practice[0]!.id };
  const load = async () =>
    (await import("./curriculum/[topic]/practice/[practice]/route")).POST;

  it("grades with no database at all when the student is in no class", async () => {
    query.mockRejectedValue(down);
    const r = await call(await load(), { answer }, params);
    expect(r).toMatchObject({ status: 200, body: { saved: null } });
    expect(query).not.toHaveBeenCalled();
  });

  it("refuses a token nobody has, and an unknown task", async () => {
    query.mockResolvedValue({ rows: [] });
    const token = { "x-student-token": "a".repeat(43) };
    expect(await call(await load(), { answer }, params, token)).toMatchObject({
      status: 401,
      body: { error: "unknown_student" },
    });
    const bad = { ...params, practice: "nope" };
    expect((await call(await load(), { answer }, bad)).status).toBe(404);
  });
});

describe("photo routes", () => {
  it("start a job for a visitor although the sign-in service is away", async () => {
    const { POST } = await import("./ai/jobs/route");
    query.mockImplementation(async (sql: string, v: unknown[]) =>
      sql.includes("insert into public.ai_jobs")
        ? { rows: [{ id: ID, status: "created", owner: v[1] }] }
        : { rows: [{ count: 1 }] },
    );
    const owner = () => query.mock.calls.at(-1)![1][1];
    expect((await call(POST, { imageKey: KEY })).status).toBe(201);
    expect(owner()).toBe("u1");
    currentUser.mockRejectedValue(down);
    expect((await call(POST, { imageKey: KEY })).status).toBe(201);
    expect(owner()).toBeNull();
    expect((await call(POST, { imageKey: "speech/x.mp3" })).status).toBe(400);
  });

  it("tell the browser which pictures it may send", async () => {
    const { POST } = await import("./uploads/route");
    const r = await call(POST, { contentType: "image/svg+xml" });
    expect(r.status).toBe(400);
    expect(r.body.accepted).toContain("image/png");
  });

  it("read no page without the guardrail", async () => {
    delete process.env.UNSEEN_GUARDRAIL_ID;
    const { POST } = await import("./ai/page/route");
    expect(await call(POST, { imageKey: KEY })).toMatchObject({
      status: 503,
      body: { error: "unavailable" },
    });
  });
});

describe("spoken pages", () => {
  it("say what the page is for, in the browser's voice when there is no other", async () => {
    const { POST } = await import("./voices/page/route");
    const r = await call(POST, { path: "/learn", voice: "Ruth", speed: 1 });
    expect(r.body).toEqual({
      text: expect.stringMatching(/^Lessons\. /),
      audioUrl: "https://s3/a.mp3",
    });
    speakUrl.mockResolvedValue(null);
    const quiet = await call(POST, { path: "/offline", voice: "Ruth" });
    expect(quiet).toMatchObject({ status: 200, body: { audioUrl: null } });
    expect((await call(POST, { path: "/x", voice: "Ruth" })).status).toBe(404);
  });
});

describe("the account", () => {
  it("is not deleted without the exact words", async () => {
    const { DELETE } = await import("./me/route");
    for (const body of [{}, { confirm: "yes" }])
      expect(await call(DELETE, body)).toMatchObject({
        status: 400,
        body: { error: "confirmation_required" },
      });
    expect(query).not.toHaveBeenCalled();
  });
});

describe("laser pointer (Unseen 2.0, 1.10)", () => {
  it("lets only the open class's teacher point, and keeps only the last point", async () => {
    const { POST } = await import("./classrooms/[code]/point/route");
    query.mockImplementation(async (sql: string) => (sql.includes("update public.classrooms") ? { rows: [{ channel: "c1", version: 4, seq: 2 }] } : { rows: [{ count: 1 }], rowCount: 1 }));
    const ok = await call(POST, { at: [1, 2] }, { code: "123456" });
    expect(ok).toMatchObject({ status: 200, body: { version: 4, seq: 2 } });
    const update = query.mock.calls.find((c) => String(c[0]).includes("update public.classrooms"))!;
    expect(String(update[0])).toMatch(/set pointer = .*where code = \$1 and owner_id = \$2 and open/s);
    expect(String(update[0])).not.toMatch(/version = /);
    expect(update[1]).toEqual(["123456", "u1", "[1,2]"]);
    query.mockImplementation(async (q: string) => (q.includes("update public.classrooms") ? { rows: [] } : { rows: [{ count: 1 }], rowCount: 1 }));
    expect((await call(POST, { at: [1, 2] }, { code: "123456" })).status).toBe(404);
    expect((await call(POST, { at: ["a", 2] }, { code: "123456" })).status).toBe(400);
  });
});

describe("feedback", () => {
  it("stores a cleaned note with no account and refuses a bad rating", async () => {
    const { POST } = await import("./feedback/route");
    currentUser.mockRejectedValue(new Error("no account needed"));
    const ok = await call(POST, { page: "/v2/lab?x=1", rating: 5, comment: "Great, mail me at a@b.co", screenReader: true });
    expect(ok).toMatchObject({ status: 201, body: { ok: true } });
    const insert = query.mock.calls.find((c) => String(c[0]).includes("insert into public.feedback"))!;
    expect(insert[1]).toEqual(["/v2/lab", 5, "Great, mail me at [email removed]", true]);
    expect((await call(POST, { page: "/", rating: 6 })).status).toBe(400);
  });
});

describe("every route", () => {
  const files = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((f) =>
      f.isDirectory()
        ? files(join(dir, f.name))
        : f.name === "route.ts"
          ? [join(dir, f.name)]
          : [],
    );

  it("answers its failures in the one shared way", () => {
    const all = files(join(process.cwd(), "app", "api"));
    expect(all.length).toBeGreaterThan(40);
    for (const file of all) {
      const code = readFileSync(file, "utf8");
      if (code.includes('"force-static"')) continue;
      expect(code, file).toMatch(/export const (GET|POST) = |= route\(/);
      expect(code, file).not.toMatch(/\btry \{|request\.json\(\)|Response\.json/);
      expect(code, file).not.toContain("force-dynamic");
    }
  });
});
