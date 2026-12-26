import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { presetById, presets } from "@unseen/engine";
import { TOPICS } from "@unseen/curriculum";

vi.mock("server-only", () => ({}));
const query = vi.fn();
vi.mock("./db", () => ({ query, hasBackend: () => true }));
const hit = vi.fn();
vi.mock("./guard", async (orig) => ({ ...(await orig<typeof import("./guard")>()), hit }));
const speakUrl = vi.fn();
const learnStored = vi.fn();
const hasAudio = vi.fn();
vi.mock("./speech", async (orig) => ({ ...(await orig<typeof import("./speech")>()), speakUrl, learnStored, hasAudio }));

const { dailyMaintenance, prewarmTours } = await import("./maintenance");
const { getHealth } = await import("./health");

let cleanups: Record<string, number>[] = [];
const log = { error: vi.spyOn(console, "error"), log: vi.spyOn(console, "log") };

/** The module remembers the day it is done for, so each test has a day of its own. */
let day = Date.UTC(2026, 11, 1);

beforeEach(() => {
  vi.useFakeTimers({ now: (day += 86_400_000), toFake: ["Date"] });
  cleanups = [{ submissions: 2, more: 0 }];
  for (const f of [query, hit, speakUrl, learnStored, hasAudio]) f.mockReset();
  log.error.mockReset().mockImplementation(() => {});
  log.log.mockReset().mockImplementation(() => {});
  query.mockImplementation(async (sql: string) => {
    if (sql.includes("cleanup_expired")) return { rows: [{ result: cleanups.shift() ?? { more: 0 } }] };
    if (sql.includes("public.diagrams")) return { rows: [{ doc: presetById("fixture-parabola")!.doc }, { doc: { broken: true } }] };
    return { rows: [{}] };
  });
  hit.mockResolvedValue({ allowed: true });
  hasAudio.mockReturnValue(true);
  speakUrl.mockResolvedValue({ url: "u", made: true, marksUrl: null });
});
afterEach(() => vi.useRealTimers());

describe("daily maintenance", () => {
  it("cleans up again while rows are left, and adds up what went", async () => {
    cleanups = [{ submissions: 500, more: 1 }, { submissions: 3, usageCounters: 1, more: 0 }];
    expect((await dailyMaintenance(Date.now() + 20_000)).cleanup).toEqual({ submissions: 503, usageCounters: 1, more: 0 });
  });

  it("leaves the rest for the next ping when the time is short", async () => {
    cleanups = [{ submissions: 500, more: 1 }, { submissions: 500, more: 1 }];
    expect((await dailyMaintenance(Date.now() + 5_000)).cleanup).toEqual({ submissions: 500, more: 1 });
  });

  it("keeps the log line the retention alarm waits for, and still narrates", async () => {
    query.mockImplementation(async (sql: string) => {
      if (sql.includes("cleanup_expired")) throw new Error("timeout");
      return { rows: [] };
    });
    const r = await dailyMaintenance(Date.now() + 20_000);
    expect(r).toMatchObject({ ran: true, cleanup: null });
    expect(JSON.parse(log.error.mock.calls[0]![0] as string).msg).toBe("cleanup failed");
  });

  it("makes only the steps that have no audio yet, each one once", async () => {
    hasAudio.mockImplementation((text: string) => !text.includes("lowest point"));
    const r = await prewarmTours(Date.now() + 20_000);
    const texts = speakUrl.mock.calls.map(([t]) => t as string);
    expect(texts.length).toBeGreaterThan(0);
    expect(new Set(texts).size).toBe(texts.length);
    expect(texts.every((t) => t.includes("lowest point"))).toBe(true);
    // The broken Library row is left out.
    expect(r).toMatchObject({ sources: presets().length + TOPICS.length + 1, made: texts.length, complete: true });
    expect(learnStored).toHaveBeenCalledOnce();
  });

  it("stops at the first step that cannot be made", async () => {
    hasAudio.mockReturnValue(false);
    speakUrl.mockResolvedValue(null);
    expect(await prewarmTours(Date.now() + 20_000)).toMatchObject({ made: 0, complete: false });
    expect(speakUrl.mock.calls.length).toBeLessThanOrEqual(5);
  });

  it("asks the database only until the day's two runs are used up", async () => {
    hit.mockResolvedValue({ allowed: false });
    for (let i = 0; i < 3; i++) expect(await dailyMaintenance(Date.now() + 20_000)).toEqual({ ran: false });
    expect(hit).toHaveBeenCalledOnce();
  });
});

describe("health", () => {
  it("answers ok with the daily work, which gets what is left of 20 seconds", async () => {
    const report = await getHealth();
    expect(report).toMatchObject({ status: "ok", service: "unseen", checks: { database: { status: "ok" } }, maintenance: { ran: true } });
    expect(learnStored).toHaveBeenCalledWith(Date.now() + 20_000);
  });

  it("is degraded within 8 seconds when the database hangs, and leaves the daily work alone", async () => {
    vi.useFakeTimers({ now: day });
    query.mockReturnValue(new Promise(() => {}));
    const report = getHealth();
    await vi.advanceTimersByTimeAsync(8_000);
    expect(await report).toMatchObject({ status: "degraded", checks: { database: { status: "error", latencyMs: expect.any(Number) } } });
    expect(await report).not.toHaveProperty("maintenance");
    expect(hit).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
