import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("server-only", () => ({}));
const { ApiError } = await import("./errors");
const { cached, json, readJson, route, streamJson } = await import("./http");

const post = (body: BodyInit, headers: HeadersInit = {}) => new Request("http://x/", { method: "POST", body, headers });
const log = vi.spyOn(console, "error").mockImplementation(() => {});
beforeEach(() => void log.mockClear());
afterEach(() => vi.useRealTimers());

describe("route", () => {
  const answer = async (error: unknown, unavailable?: string) => {
    const res = await route("test", () => Promise.reject(error), unavailable)(post("{}"));
    return { status: res.status, body: await res.json(), retry: res.headers.get("retry-after"), cache: res.headers.get("cache-control") };
  };
  const pg = (code: string, constraint?: string) => Object.assign(new Error("pg"), { code, constraint });

  it("passes an answer through", async () => {
    const res = await route("test", () => json({ ok: 1 }, 201))(post("{}"));
    expect(res.status).toBe(201);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(cached({}).headers.get("cache-control")).toContain("public");
  });

  it("gives a failure its own status and code, and is never cached", async () => {
    expect(await answer(new ApiError(429, "rate_limited", { retryAfter: 12 }))).toEqual({ status: 429, body: { error: "rate_limited" }, retry: "12", cache: "no-store" });
    expect((await answer(new ApiError(400, "invalid_task", { body: { message: "The target point is missing." } }))).body).toEqual({ error: "invalid_task", message: "The target point is missing." });
    expect(log).not.toHaveBeenCalled();
  });

  it("calls a fault that passes unavailable, in the route's own word, and says when to come back", async () => {
    const down = Object.assign(new Error("reset"), { code: "ECONNRESET" });
    expect(await answer(down)).toMatchObject({ status: 503, body: { error: "unavailable" }, retry: "5" });
    expect((await answer(down, "tutor_unavailable")).body).toEqual({ error: "tutor_unavailable" });
    expect((await answer(new ApiError(503, "daily_ai_budget_reached"), "tutor_unavailable")).body).toEqual({ error: "daily_ai_budget_reached" });
  });

  it("does not hide a bug behind an outage, and logs where it is without the request", async () => {
    expect(await answer(new TypeError("x is undefined"))).toMatchObject({ status: 500, body: { error: "internal_error" }, retry: null });
    const line = JSON.parse(log.mock.calls[0]![0] as string) as Record<string, string>;
    expect(line).toMatchObject({ msg: "request failed", route: "test", status: 500, error: "TypeError: x is undefined" });
    expect(line.at).toContain("http.test.ts");
  });

  it("understands what the database refuses", async () => {
    expect(await answer(pg("23514", "submissions_actions_check"))).toMatchObject({ status: 413, body: { error: "too_large" } });
    expect(await answer(pg("23514", "some_other_check"))).toMatchObject({ status: 500 });
    expect(await answer(pg("UN001"))).toMatchObject({ status: 409, body: { error: "quota_reached" } });
    expect(await answer(pg("53100"))).toMatchObject({ status: 503, body: { error: "storage_full" } });
  });
});

describe("readJson", () => {
  const Body = z.object({ a: z.number() });

  it("returns the checked body", async () => {
    expect(await readJson(post('{"a":1,"b":2}'), Body)).toEqual({ a: 1 });
  });

  it("refuses what is not JSON or has another shape, in the route's own word if it has one", async () => {
    for (const body of ["", "{", '{"a":"1"}', "null"]) await expect(readJson(post(body), Body)).rejects.toMatchObject({ status: 400, code: "invalid_body" });
    await expect(readJson(post("{}"), Body, { invalid: new ApiError(400, "confirmation_required") })).rejects.toMatchObject({ code: "confirmation_required" });
  });

  it("stops reading a body that is too large, also when its header lies", async () => {
    await expect(readJson(post("{}", { "content-length": "999" }), Body, { maxBytes: 100 })).rejects.toMatchObject({ status: 413, code: "too_large" });
    let sent = 0;
    const endless = new ReadableStream<Uint8Array>({
      pull(c) {
        sent++;
        c.enqueue(new Uint8Array(40));
      },
    });
    const request = new Request("http://x/", { method: "POST", body: endless, duplex: "half" } as RequestInit);
    await expect(readJson(request, Body, { maxBytes: 100 })).rejects.toMatchObject({ status: 413 });
    expect(sent).toBeLessThan(8);
  });
});

describe("streamJson", () => {
  it("keeps the connection alive, then sends the answer as valid JSON", async () => {
    vi.useFakeTimers();
    let finish!: (v: unknown) => void;
    const res = streamJson("test", () => new Promise((r) => (finish = r)));
    const text = res.text();
    await vi.advanceTimersByTimeAsync(11_000);
    finish({ status: "done" });
    expect(await text).toBe('   {"status":"done"}');
    expect(JSON.parse(await text)).toEqual({ status: "done" });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("puts a failure into the body, because the status is already sent", async () => {
    const res = streamJson("test", () => Promise.reject(new ApiError(422, "page_unreadable")));
    expect(res.status).toBe(200);
    expect(JSON.parse(await res.text())).toEqual({ error: "page_unreadable", httpStatus: 422 });
  });

  it("lets the work finish when the visitor leaves, and writes nothing more", async () => {
    vi.useFakeTimers();
    const ended = vi.fn();
    const res = streamJson("test", async () => {
      await new Promise((r) => setTimeout(r, 20_000));
      ended();
      return {};
    });
    const reader = res.body!.getReader();
    await reader.read();
    await reader.cancel();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(ended).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
});
