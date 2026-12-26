import { afterEach, describe, expect, it, vi } from "vitest";
import { call, totalMinutes } from "./api";

afterEach(() => vi.unstubAllGlobals());
const answers = (body: unknown, init: ResponseInit) =>
  vi.stubGlobal("fetch", async () => Response.json(body, init));

describe("teacher calls", () => {
  it("computes the test time with extra time", () => {
    expect(totalMinutes(40, 25)).toBe(50);
    expect(totalMinutes(30, 50)).toBe(45);
    expect(totalMinutes(10, 0)).toBe(10);
  });
  it("puts a failure into words: its own, the server's or those of every route", async () => {
    answers({ error: "teacher_profile_required" }, { status: 403 });
    expect(await call("POST", "/x")).toMatchObject({
      ok: false,
      status: 403,
      error: expect.stringMatching(/profile/) as string,
    });
    answers(
      { error: "rate_limited" },
      { status: 429, headers: { "retry-after": "700" } },
    );
    expect(await call("POST", "/x")).toMatchObject({
      error: "Too many changes in a short time. Try again in 12 minutes.",
    });
    answers(
      { error: "invalid_task", message: "Choose a key point first." },
      { status: 400 },
    );
    expect(await call("POST", "/x")).toMatchObject({
      error: "Choose a key point first.",
    });
    answers({ error: "quota_reached" }, { status: 409 });
    expect(await call("POST", "/x")).toMatchObject({
      error: expect.stringMatching(/Delete something/) as string,
    });
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
    expect(await call("GET", "/x")).toMatchObject({
      status: 0,
      error: expect.stringMatching(/cannot be reached/) as string,
    });
  });
});
