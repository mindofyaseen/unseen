import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const query = vi.fn();
vi.mock("./db", () => ({ query }));
const { challengeStats } = await import("./challenge");
const fresh = async () => {
  vi.resetModules();
  return import("./impact");
};

const row = (extra: object = {}) => ({
  since: "2026-12-07",
  totals: { challenge_run: [4, 310], challenge_perfect: [1, 0], photo_high: [2, 30_000], photo_low: [1, 9_000], photo_failed: [1, 6_000], ai_answer: [10, 5_000], homework_handed_in: [3, 250], narration_requested: [7, 0], touch_copy_stl: [2, 0], class_joined: [5, 0] },
  activity: [{ day: "2026-12-23", count: 3 }],
  subjects: [{ subject: "math", count: 3 }, { subject: "music", count: 1 }],
  verified: 4,
  teachers: 2,
  schools: 1,
  ...extra,
});

beforeEach(() => void query.mockReset().mockResolvedValue({ rows: [row()] }));

describe("impact totals", () => {
  it("come from the events that were counted, with the day they start", async () => {
    const { impactStats } = await fresh();
    const s = await impactStats();
    expect(s.since).toBe("2026-12-07");
    expect(s.challenge).toEqual({ runs: 4, averageScore: 77.5, perfectRuns: 1 });
    expect(s.diagrams).toMatchObject({ photoConverted: 3, photoMedium: 0, published: 4, teacherVerified: 4, bySubject: [{ subject: "Math", count: 3 }, { subject: "music", count: 1 }] });
    expect(s.teaching).toMatchObject({ submissions: 3, averageHomeworkScore: 83.3, studentsJoined: 5, liveClasses: 0 });
    expect(s.audio).toEqual({ tourPlays: 7, narratedSteps: 0 });
    expect(s.touchCopies).toEqual({ pdf: 0, svg: 0, stl: 2 });
    expect(s.activity).toEqual([{ day: "2026-12-23", count: 3 }]);
  });

  it("count the cost of every model call, and for each photo only what photos cost", async () => {
    const { impactStats } = await fresh();
    expect((await impactStats()).cost).toEqual({ aiMicros: 50_000, perPhotoMicros: 15_000 });
  });

  it("are empty, not broken, before the first event", async () => {
    query.mockResolvedValue({ rows: [row({ since: null, totals: null, subjects: [] })] });
    const { impactStats } = await fresh();
    expect(await impactStats()).toMatchObject({ since: null, challenge: { runs: 0, averageScore: null }, cost: { aiMicros: 0, perPhotoMicros: null }, diagrams: { published: 0 } });
  });

  it("are read once a minute, shared by visitors who come together, and again after a fault", async () => {
    vi.useFakeTimers();
    const { impactStats } = await fresh();
    query.mockRejectedValueOnce(new Error("down"));
    await expect(impactStats()).rejects.toThrow("down");
    await Promise.all([impactStats(), impactStats(), impactStats()]);
    expect(query).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(60_001);
    await impactStats();
    expect(query).toHaveBeenCalledTimes(3);
    vi.useRealTimers();
  });

  it("lose a count rather than the visitor's request", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    query.mockRejectedValue(new Error("down"));
    const { countImpact } = await fresh();
    await expect(countImpact("touch_copy_pdf")).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});

describe("challenge totals", () => {
  it("come from the same place", async () => {
    query.mockResolvedValue({ rows: [{ metric: "challenge_run", events: "3", total: "200" }, { metric: "challenge_perfect", events: "1", total: "0" }] });
    expect(await challengeStats()).toEqual({ runs: 3, averageScore: 66.7, perfectRuns: 1 });
    query.mockResolvedValue({ rows: [] });
    expect(await challengeStats()).toEqual({ runs: 0, averageScore: null, perfectRuns: 0 });
  });
});
