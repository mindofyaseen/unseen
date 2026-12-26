import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { guardInput, guardOutput } = await import("./guardrail");

beforeEach(() => {
  process.env.UNSEEN_GUARDRAIL_ID = "g";
  process.env.UNSEEN_GUARDRAIL_VERSION = "3";
});

describe("a guardrail check", () => {
  it("ends after 5 seconds, or sooner when the caller has less time", async () => {
    const limits = vi.spyOn(AbortSignal, "timeout");
    const apply = vi.fn(async () => ({ action: "NONE" }));
    await guardInput("x", "t", { apply });
    await guardOutput("x", "t", { apply, deadline: Date.now() + 1_500 });
    await guardOutput("x", "t", { apply, deadline: Date.now() - 1 });
    const [first, second, third] = limits.mock.calls.map(([ms]) => ms);
    expect(first).toBe(5_000);
    expect(second).toBeLessThanOrEqual(1_500);
    expect(second).toBeGreaterThan(1_300);
    expect(third).toBe(1);
    limits.mockRestore();
  });

  it("that fails gives no result, so nothing goes on unchecked", async () => {
    const apply = (_: unknown, signal: AbortSignal) => new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason as Error)));
    await expect(guardInput("x", "t", { apply, deadline: Date.now() + 20 })).rejects.toMatchObject({ name: "TimeoutError" });
  });

  it("logs why it stepped in, never the words", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await guardInput("my number is 0300 1234567", "t", {
      apply: async () => ({ action: "GUARDRAIL_INTERVENED", outputs: [{ text: "my number is {PHONE}" }], assessments: [{ sensitiveInformationPolicy: { piiEntities: [{ type: "PHONE", action: "ANONYMIZED", match: "0300 1234567" }] } }] }),
    });
    expect(log.mock.calls[0]![0]).toContain("pii:PHONE:ANONYMIZED");
    expect(log.mock.calls[0]![0]).not.toContain("0300");
    log.mockRestore();
  });
});
