import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("./db", () => ({ query: vi.fn() }));

const { ChallengeRunInput } = await import("./challenge");

describe("ChallengeRunInput", () => {
  it("accepts a valid run and applies defaults", () => {
    const r = ChallengeRunInput.parse({ diagramId: "fixture-parabola", targetKind: "vertex", errorRatio: 0.01, score: 100, durationMs: 12000 });
    expect(r.inputKind).toBe("keyboard");
    expect(r.usedHaptics).toBe(false);
  });

  it.each([
    { diagramId: "x; drop table", targetKind: "vertex", errorRatio: 0, score: 1, durationMs: 1 },
    { diagramId: "ok", targetKind: "nope", errorRatio: 0, score: 1, durationMs: 1 },
    { diagramId: "ok", targetKind: "vertex", errorRatio: -1, score: 1, durationMs: 1 },
    { diagramId: "ok", targetKind: "vertex", errorRatio: 0, score: 101, durationMs: 1 },
    { diagramId: "ok", targetKind: "vertex", errorRatio: 0, score: 1.5, durationMs: 1 },
  ])("rejects %o", (body) => {
    expect(ChallengeRunInput.safeParse(body).success).toBe(false);
  });
});
