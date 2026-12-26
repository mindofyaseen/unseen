import { describe, expect, it } from "vitest";
import { failureWords } from "./failures";

const fallback = "Fallback.";

describe("what a failure means in words", () => {
  it("knows every code the API table names, and says the page's own words first", () => {
    for (const code of [
      "invalid_body",
      "quota_reached",
      "too_large",
      "rate_limited",
      "internal_error",
      "unavailable",
      "storage_full",
    ])
      expect(failureWords(code, { fallback })).toMatch(/^(?!Fallback).*\.$/);
    const own = { unavailable: "Homework cannot be reached right now." };
    expect(failureWords("unavailable", { fallback, own })).toBe(
      own.unavailable,
    );
    expect(failureWords("nobody_foresaw_this", { fallback })).toBe(fallback);
    expect(failureWords(undefined, { fallback })).toBe(fallback);
  });

  it("says when a limit starts again only as the server said it", () => {
    const at = (retryAfter: string | null) =>
      failureWords("rate_limited", { fallback, retryAfter });
    expect(at("40")).toMatch(/Try again in a minute\.$/);
    expect(at("700")).toMatch(/Try again in 12 minutes\.$/);
    expect(at("40000")).toMatch(/Try again in about 11 hours\.$/);
    expect(at(null)).toMatch(/Try again later\.$/);
  });
});
