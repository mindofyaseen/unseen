import { describe, expect, it } from "vitest";
import { comparison } from "./review";

describe("the review in words", () => {
  it("says what was found and what to check", () => {
    expect(
      comparison(
        {
          report: { checks: [{ id: "a", status: "pass", message: "" }] },
          crosscheck: { agreement: 1, mismatches: [] },
        },
        "Parabola",
      ),
    ).toBe("Found: Parabola. Every check agreed.");
    const mixed = comparison(
      {
        report: {
          checks: [
            { id: "a", status: "warn", message: "" },
            { id: "b", status: "fail", message: "" },
          ],
        },
        crosscheck: {
          agreement: 0.5,
          mismatches: [{ question: "q", expected: "e", got: "g" }],
        },
      },
      "Circuit",
    );
    expect(mixed).toBe(
      "Found: Circuit. 1 check failed. 1 check to review. The second model saw 1 thing differently.",
    );
  });
});
