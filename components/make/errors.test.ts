import { describe, expect, it } from "vitest";
import { PipelineError, errorWords, isBudget, needsPicture } from "./errors";

const words = (code: string, retryAfter?: string) =>
  errorWords(new PipelineError(code, retryAfter));

describe("what a failed photo says", () => {
  it("has words for every code the photo and page routes answer", () => {
    for (const code of [
      "picture_unreadable",
      "invalid_body",
      "upload_refused",
      "upload_failed",
      "image_not_found",
      "extraction_failed",
      "extraction_error",
      "page_unreadable",
      "check_error",
      "invalid_document",
      "timed_out",
      "model_busy_retry",
      "rate_limited",
      "daily_ai_budget_reached",
      "storage_full",
      "internal_error",
      "unavailable",
    ])
      expect(words(code), code).toMatch(/^(?!Something went wrong\. ).*\.$/);
    expect(errorWords(new Error("a surprise"), "Fallback.")).toBe("Fallback.");
  });
  it("says when the limit starts again only as the server said it", () => {
    expect(words("rate_limited", "40000")).toContain("in about 11 hours");
    expect(words("rate_limited")).toContain("try again later");
  });
  it("knows when the budget is spent and when only another picture helps", () => {
    expect(isBudget(new PipelineError("daily_ai_budget_reached"))).toBe(true);
    expect(isBudget(new PipelineError("unavailable"))).toBe(false);
    expect(needsPicture(new PipelineError("picture_unreadable"))).toBe(true);
    expect(needsPicture(new Error("a surprise"))).toBe(false);
  });
});
