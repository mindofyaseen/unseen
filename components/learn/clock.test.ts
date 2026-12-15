import { describe, expect, it } from "vitest";
import { clockText } from "./clock";

describe("clockText", () => {
  it("shows minutes and seconds, and hours when needed", () => {
    expect(clockText(65_000)).toBe("1:05");
    expect(clockText(3_725_000)).toBe("1:02:05");
    expect(clockText(400)).toBe("0:01");
    expect(clockText(-10)).toBe("0:00");
  });
});
