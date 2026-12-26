import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const query = vi.fn();
vi.mock("../db", () => ({ query }));
const { budgetAvailable, requireBudget, spend } = await import("./budget");

const day = new Date("2026-12-23T15:00:00Z");
const today = new Date("2026-12-23T00:00:00Z");

beforeEach(() => {
  process.env.AMPLIFY_BACKEND_URL = "https://b.example";
  delete process.env.UNSEEN_AI_DAILY_BUDGET_USD;
  query.mockReset().mockResolvedValue({ rows: [{ cost: "0", stopped: false }] });
});

describe("the day's AI budget", () => {
  it("is 5 dollars unless a variable says something else", async () => {
    query.mockResolvedValue({ rows: [{ cost: "4999999", stopped: false }] });
    expect(await budgetAvailable(day)).toBe(true);
    expect(query.mock.calls[0]![1]).toEqual([today]);
    query.mockResolvedValue({ rows: [{ cost: "5000000", stopped: false }] });
    expect(await budgetAvailable(day)).toBe(false);
    await expect(requireBudget()).rejects.toMatchObject({ status: 503, code: "daily_ai_budget_reached" });
    process.env.UNSEEN_AI_DAILY_BUDGET_USD = "10";
    expect(await budgetAvailable(day)).toBe(true);
  });

  it("can be stopped at once with a row in the database", async () => {
    query.mockResolvedValue({ rows: [{ cost: "0", stopped: true }] });
    expect(await budgetAvailable(day)).toBe(false);
  });

  it("gets the cost of every call, and the Impact totals get what no photo job counts", async () => {
    await spend(250, false, day);
    expect(query.mock.calls.map(([sql, v]) => [/impact_add/.test(sql) ? "impact" : "budget", v])).toEqual([
      ["budget", [today, 250]],
      ["impact", ["ai_answer", 250]],
    ]);
    query.mockClear();
    await spend(250, true, day);
    expect(query).toHaveBeenCalledOnce();
  });

  it("never fails an answer that is already paid for", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    query.mockRejectedValue(new Error("down"));
    await expect(spend(250, false, day)).resolves.toBeUndefined();
    expect(JSON.parse(log.mock.calls[0]![0] as string)).toMatchObject({ msg: "ai cost not recorded", costMicros: 250 });
    vi.restoreAllMocks();
  });

  it("is not touched by an evaluation without a backend", async () => {
    delete process.env.AMPLIFY_BACKEND_URL;
    await spend(250, false, day);
    expect(query).not.toHaveBeenCalled();
  });
});
