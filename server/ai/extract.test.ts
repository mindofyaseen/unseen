import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("../db", () => ({ query: vi.fn() }));

const { normalizeCandidate, toolSchema } = await import("./extract");
const { isTransient } = await import("./converse");

describe("normalizeCandidate", () => {
  it("drops a grid without a usable major step", () => {
    const c = normalizeCandidate({ space: { grid: { major: 0, minor: 0.5 } } });
    expect((c.space as { grid?: unknown }).grid).toBeUndefined();
  });
  it("drops only a bad minor step", () => {
    const c = normalizeCandidate({ space: { grid: { major: 1, minor: 0 } } });
    expect((c.space as { grid: unknown }).grid).toEqual({ major: 1 });
  });
});

describe("toolSchema", () => {
  it("removes keywords some model decoders reject", () => {
    const text = JSON.stringify(toolSchema());
    expect(text).not.toContain("propertyNames");
    expect(text).not.toContain("$schema");
  });
});

describe("isTransient", () => {
  it("retries deadlines and throttles, never validation or access errors", () => {
    expect(isTransient({ name: "AbortError" })).toBe(true);
    expect(isTransient({ name: "ThrottlingException" })).toBe(true);
    expect(isTransient({ name: "ValidationException" })).toBe(false);
    expect(isTransient({ name: "AccessDeniedException" })).toBe(false);
    expect(isTransient(null)).toBe(false);
  });
});
