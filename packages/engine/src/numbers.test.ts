import { describe, expect, it } from "vitest";
import { withDigits } from "./numbers";

describe("withDigits", () => {
  it.each([
    ["two", "2"],
    ["twenty five", "25"],
    ["one hundred and fifty ohm", "150 ohm"],
    ["one thousand two hundred", "1200"],
    ["a hundred and a thousand", "100 and 1000"],
    ["two thousand five hundred and six", "2506"],
    ["three million", "3000000"],
    ["2 hundred", "200"],
    ["2.5 thousand", "2500"],
    ["two point five", "2.5"],
    ["zero point zero five", "0.05"],
    ["2 point 5", "2.5"],
    ["point five", "0.5"],
    ["minus two point five", "minus 2.5"],
  ])("reads %s", (spoken, digits) => expect(withDigits(spoken)).toBe(digits));

  it("keeps the numbers of a list apart", () => {
    expect(withDigits("one hundred and two hundred ohm")).toBe("100 and 200 ohm");
    expect(withDigits("sides three four and five")).toBe("sides 3 4 and 5");
    expect(withDigits("20 5 and 18")).toBe("20 5 and 18");
    expect(withDigits("three 100 ohm resistors")).toBe("3 100 ohm resistors");
    expect(withDigits("one and three")).toBe("1 and 3");
  });

  it("joins thousands written with a comma, not a list", () => {
    expect(withDigits("1,000 ohm and 12,500 ohm")).toBe("1000 ohm and 12500 ohm");
    expect(withDigits("3,4,5")).toBe("3,4,5");
  });

  it("leaves other words alone", () => {
    for (const s of ["a hundredth", "the point is here", "tension", "someone", "constructor", ""]) expect(withDigits(s)).toBe(s);
  });
});
