import { describe as suite, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { ApiError, describe, found, isDuplicate, isTemporary } = await import("./errors");

const named = (name: string, extra: object = {}) => Object.assign(new Error(name), { name, ...extra });
const coded = (code: string) => Object.assign(new Error(code), { code });

suite("isTemporary", () => {
  it.each([
    ["a deadline of ours", named("AbortError")],
    ["a timeout", named("TimeoutError")],
    ["a busy model", named("ThrottlingException")],
    ["a model that failed inside", named("ModelErrorException")],
    ["any AWS fault on their side", named("SomethingNew", { $fault: "server" })],
    ["a refused connection", coded("ECONNREFUSED")],
    ["a reset connection", coded("ECONNRESET")],
    ["fetch, which hides the reason in its cause", Object.assign(new TypeError("fetch failed"), { cause: coded("UND_ERR_CONNECT_TIMEOUT") })],
    ["Postgres shutting down", coded("57P01")],
    ["a statement that ran too long", coded("57014")],
    ["two transactions in each other's way", coded("40P01")],
    ["no free connection", new Error("timeout exceeded when trying to connect")],
    ["a lost connection", new Error("Connection terminated unexpectedly")],
    ["the database service without an answer", named("DatabaseConnectorError", { status: 0 })],
    ["our own 503", new ApiError(503, "unavailable")],
  ])("is true for %s", (_, error) => expect(isTemporary(error)).toBe(true));

  it.each([
    ["a request the model refuses", named("ValidationException")],
    ["a missing right", named("AccessDeniedException")],
    ["a broken rule of a table", coded("23514")],
    ["a wrong statement", coded("42601")],
    ["the database service saying no", named("DatabaseConnectorError", { status: 403 })],
    ["a bug", new TypeError("x is undefined")],
    ["our own 404", new ApiError(404, "not_found")],
    ["nothing", null],
  ])("is false for %s", (_, error) => expect(isTemporary(error)).toBe(false));
});

suite("small helpers", () => {
  it("answers 404 for every kind of nothing", () => {
    expect(found({ id: 1 })).toEqual({ id: 1 });
    for (const nothing of [null, undefined, false, 0, ""] as const) expect(() => found(nothing)).toThrowError(expect.objectContaining({ status: 404, code: "not_found" }));
  });

  it("knows a duplicate", () => {
    expect(isDuplicate(coded("23505"))).toBe(true);
    expect(isDuplicate(coded("23503"))).toBe(false);
    expect(isDuplicate(null)).toBe(false);
  });

  it("describes a failure in one line with its cause and place", () => {
    const line = describe(new ApiError(503, "delete_failed", { cause: named("AuthError") }));
    expect(line.error).toBe("ApiError: delete_failed (AuthError: AuthError)");
    expect(line.at).toContain("errors.test.ts");
    expect(describe("text").error).toBe("text");
    expect(describe(new Error("x".repeat(900))).error).toHaveLength(300);
  });
});
