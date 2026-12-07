import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({ query: vi.fn() }));

const { clientIp, subjectFor, windowStart } = await import("./guard");

describe("guard helpers", () => {
  it("takes the first forwarded IP", () => {
    expect(clientIp(new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" }))).toBe("203.0.113.9");
    expect(clientIp(new Headers())).toBe("unknown");
  });

  it("hashes identifiers and never returns the raw IP", () => {
    const s = subjectFor("203.0.113.9");
    expect(s).toMatch(/^ip:[\w-]{32}$/);
    expect(s).not.toContain("203");
    expect(subjectFor("203.0.113.9")).toBe(s);
  });

  it("aligns windows", () => {
    expect(windowStart(new Date("2026-12-07T10:42:13Z"), 3600).toISOString()).toBe("2026-12-07T10:00:00.000Z");
  });
});
