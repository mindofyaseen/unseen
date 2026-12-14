import { describe, expect, it } from "vitest";
import { hudNumber } from "./StageHud";

describe("hudNumber", () => {
  it("fixes decimals and uses a real minus sign", () => {
    expect(hudNumber(3.14159)).toBe("3.14");
    expect(hudNumber(-0.2)).toBe("\u22120.20");
    expect(hudNumber(440, 1)).toBe("440.0");
  });

  it("never shows a negative zero or a broken value", () => {
    expect(hudNumber(-0.001)).toBe("0.00");
    expect(hudNumber(Number.NaN)).toBe("--");
  });
});
