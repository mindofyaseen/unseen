import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const query = vi.fn();
vi.mock("./db", () => ({ query }));
const getUser = vi.fn();
let options: { fetch: typeof fetch } | undefined;
vi.mock("@aws-amplifygen3/auth-js/server", () => ({
  createServerAuth: (o: { fetch: typeof fetch }) => {
    options = o;
    return { getUser };
  },
  getSessionCookie: (request: Request) => /session=(\w+)/.exec(request.headers.get("cookie") ?? "")?.[1] ?? null,
}));

const { currentUser, requireTeacher, requireUser } = await import("./auth");

let n = 0;
/** A request of a session no other test uses. */
const visit = (token = `t${++n}`, other = "") => new Request("https://x/api", { headers: { cookie: `${other}session=${token}` } });
const signedIn = (id = "u1") => ({ data: { user: { id, email: "a@b.c", secret: "x" } }, error: null });

beforeEach(() => {
  process.env.AMPLIFY_BACKEND_URL = "https://b.example";
  process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY = "k";
  getUser.mockReset().mockResolvedValue(signedIn());
  query.mockReset();
});
afterEach(() => vi.useRealTimers());

describe("currentUser", () => {
  it("does not ask the sign-in service about a visitor without a session", async () => {
    expect(await currentUser(new Request("https://x/api"))).toBeNull();
    expect(getUser).not.toHaveBeenCalled();
  });

  it("returns only the id and the email", async () => {
    expect(await currentUser(visit())).toEqual({ id: "u1", email: "a@b.c" });
  });

  it("asks once for requests that arrive together and for 30 seconds after", async () => {
    vi.useFakeTimers();
    await Promise.all([currentUser(visit("same")), currentUser(visit("same", "theme=dark; "))]);
    await currentUser(visit("same"));
    expect(getUser).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(30_001);
    await currentUser(visit("same"));
    expect(getUser).toHaveBeenCalledTimes(2);
  });

  it("does not remember a refused session", async () => {
    getUser.mockResolvedValueOnce({ data: { user: null }, error: { status: 401 } });
    expect(await currentUser(visit("later"))).toBeNull();
    expect(await currentUser(visit("later"))).toMatchObject({ id: "u1" });
  });

  it("calls a fault of the sign-in service a fault, not a signed-out teacher", async () => {
    for (const status of [undefined, 0, 500, 503, 429]) {
      getUser.mockResolvedValueOnce({ data: { user: null }, error: Object.assign(new Error("down"), { status }) });
      await expect(currentUser(visit()), String(status)).rejects.toMatchObject({ status: 503, code: "unavailable" });
    }
    getUser.mockResolvedValueOnce({ data: { user: null }, error: Object.assign(new Error("down"), { status: 503 }) });
    await currentUser(visit("again")).catch(() => null);
    expect(await currentUser(visit("again"))).toMatchObject({ id: "u1" });
  });

  it("asks again when the answer must be fresh, and forgets what it knew", async () => {
    await currentUser(visit("f"));
    await currentUser(visit("f"), { fresh: true });
    await currentUser(visit("f"));
    expect(getUser).toHaveBeenCalledTimes(3);
  });

  it("ends the library's own retries after 8 seconds", async () => {
    vi.useFakeTimers();
    const limits = vi.spyOn(AbortSignal, "timeout");
    await currentUser(visit());
    expect(limits).toHaveBeenCalledWith(8_000);
    const real = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response());
    const own = new AbortController();
    await options!.fetch("https://b.example/auth", { signal: own.signal });
    const { signal } = real.mock.calls[0]![1]!;
    own.abort();
    expect(signal!.aborted).toBe(true);
    vi.restoreAllMocks();
  });

  it("says unavailable without a backend", async () => {
    delete process.env.AMPLIFY_BACKEND_URL;
    await expect(currentUser(visit())).rejects.toMatchObject({ status: 503 });
  });
});

describe("who may go on", () => {
  it("needs a session, and for teachers a saved profile", async () => {
    await expect(requireUser(new Request("https://x/api"))).rejects.toMatchObject({ status: 401, code: "sign_in_required" });
    query.mockResolvedValueOnce({ rows: [] });
    await expect(requireTeacher(visit())).rejects.toMatchObject({ status: 403, code: "teacher_profile_required" });
    query.mockResolvedValueOnce({ rows: [{}] });
    expect(await requireTeacher(visit())).toMatchObject({ id: "u1" });
  });
});
