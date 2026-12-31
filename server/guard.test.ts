import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const query = vi.fn();
vi.mock("./db", () => ({ query }));

const { LIMITS, clientNetwork, enforce, forwardedEntries, subjectFor, visitor, windowStart } = await import("./guard");
beforeEach(() => void query.mockReset());

describe("guard helpers", () => {
  it("reads the visitor from the end of the proxy chain, never from what the caller put in front", () => {
    const of = (chain: string) => clientNetwork(new Headers({ "x-forwarded-for": chain }));
    // Production adds four entries: the visitor and three machines of its own.
    const platform = "203.0.113.9, 10.0.0.1, 10.0.0.2, 10.0.0.3";
    expect(of(platform)).toBe("203.0.113.9");
    expect(of(`198.51.100.7, ${platform}`)).toBe("203.0.113.9");
    expect(of(`198.51.100.7, 198.51.100.8, 198.51.100.9, ${platform}`)).toBe("203.0.113.9");
    expect(of("203.0.113.9")).toBe("203.0.113.9");
    expect(clientNetwork(new Headers())).toBe("unknown");
  });

  it("counts one IPv6 customer as one visitor", () => {
    const of = (ip: string) => clientNetwork(new Headers({ "x-forwarded-for": `${ip}, 10.0.0.1` }));
    expect(of("2001:db8:12:34:aaaa::1")).toBe(of("2001:0db8:0012:0034:bbbb:cccc:dddd:eeee"));
    expect(of("2001:db8::1")).toBe("2001:db8:0:0::/64");
    expect(of("::ffff:203.0.113.9")).toBe("203.0.113.9");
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

describe("withEnvMax", () => {
  it("overrides the maximum only with a positive integer", async () => {
    const { withEnvMax, LIMITS } = await import("./guard");
    process.env.TEST_MAX = "50";
    expect(withEnvMax(LIMITS.aiJob, "TEST_MAX").max).toBe(50);
    process.env.TEST_MAX = "-3";
    expect(withEnvMax(LIMITS.aiJob, "TEST_MAX").max).toBe(LIMITS.aiJob.max);
    process.env.TEST_MAX = "abc";
    expect(withEnvMax(LIMITS.aiJob, "TEST_MAX").max).toBe(LIMITS.aiJob.max);
    delete process.env.TEST_MAX;
  });
});

describe("enforce", () => {
  const now = new Date("2026-12-07T10:42:13Z");

  it("counts paid work in the database and says how long the window still lasts", async () => {
    query.mockResolvedValue({ rows: [{ count: LIMITS.upload.max }] });
    await enforce("ip:a", LIMITS.upload, now);
    expect(query.mock.calls[0]![1]).toEqual(["ip:a", "upload", new Date("2026-12-07T10:00:00Z")]);
    query.mockResolvedValue({ rows: [{ count: LIMITS.upload.max + 1 }] });
    await expect(enforce("ip:a", LIMITS.upload, now)).rejects.toMatchObject({ status: 429, code: "rate_limited", detail: { retryAfter: 17 * 60 + 47 } });
  });

  it("counts a flood of cheap requests in memory, for each caller and window", async () => {
    const limit = { bucket: "test", max: 3, windowSec: 60, inMemory: true } as const;
    for (let i = 0; i < 3; i++) await enforce("a", limit, now);
    await expect(enforce("a", limit, now)).rejects.toMatchObject({ status: 429, detail: { retryAfter: 47 } });
    await enforce("b", limit, now);
    await enforce("a", limit, new Date(now.getTime() + 60_000));
    expect(query).not.toHaveBeenCalled();
  });

  it("logs the first refusal of each window once, without the visitor (WA-F14)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const limit = { bucket: "flood", max: 2, windowSec: 60, inMemory: true } as const;
    for (let i = 0; i < 2; i++) await enforce("ip:secret", limit, now);
    for (let i = 0; i < 5; i++) await expect(enforce("ip:secret", limit, now)).rejects.toMatchObject({ status: 429 });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.parse(warn.mock.calls[0]![0] as string)).toEqual({ msg: "rate limited", bucket: "flood", windowSec: 60 });
    expect(warn.mock.calls[0]![0]).not.toContain("secret");
    warn.mockRestore();
  });

  it("keeps money, storage and class codes in the database", () => {
    const shared = ["aiJob", "upload", "tutorQuestion", "cloudCoach", "assistant", "tourRequest", "pollyDaily", "classJoin", "studyJoin", "submission", "challengeRun"] as const;
    for (const name of shared) expect(LIMITS[name], name).not.toHaveProperty("inMemory");
  });

  it("lets a whole class behind one address hand in", () => {
    for (const name of ["submission", "challengeRun", "studyJoin", "classJoin"] as const) expect(LIMITS[name].max / LIMITS[name].windowSec, name).toBeGreaterThanOrEqual(600 / 3600);
  });
});

describe("who is counted", () => {
  it("counts the entries of the proxy chain for the health check", () => {
    expect(forwardedEntries(new Headers({ "x-forwarded-for": "203.0.113.9, 10.0.0.1" }))).toBe(2);
    expect(forwardedEntries(new Headers())).toBe(0);
  });

  it("uses a random salt when none is set, so an address cannot be found by trying them all", async () => {
    const before = process.env.UNSEEN_HASH_SALT;
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    delete process.env.UNSEEN_HASH_SALT;
    const hashes = new Set<string>();
    for (let i = 0; i < 2; i++) {
      vi.resetModules();
      const guard = await import("./guard");
      hashes.add(guard.subjectFor("203.0.113.9"));
      hashes.add(guard.subjectFor("203.0.113.9"));
    }
    expect(hashes.size).toBe(2);
    expect(warn).toHaveBeenCalledTimes(2);
    process.env.UNSEEN_HASH_SALT = "s";
    const request = new Request("http://x/", { headers: { "x-forwarded-for": "203.0.113.9, 10.0.0.1" } });
    expect(visitor(request)).toBe(subjectFor("203.0.113.9"));
    if (before === undefined) delete process.env.UNSEEN_HASH_SALT;
    else process.env.UNSEEN_HASH_SALT = before;
    warn.mockRestore();
  });
});
