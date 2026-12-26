import { describe, expect, it } from "vitest";
import { clearArea, framing } from "./framing";

describe("framing the picture beside the text", () => {
  it("puts the picture beside the text on a wide screen", () => {
    const c = clearArea(1440, [80, 200, 624, 700], 76, 830);
    expect(c).toEqual([648, 76, 1440, 830]);
  });

  it("puts the picture below the text when the side would be too narrow (half screen, phones)", () => {
    const c = clearArea(960, [54, 120, 600, 560], 76, 930);
    expect(c[0]).toBe(0);
    expect(c[1]).toBe(584);
  });

  it("centres the camera's target in the clear area; the reference area needs no pull back", () => {
    const wide = framing(1440, 900, [648, 0, 1440, 831]);
    expect(wide.offsetX).toBeCloseTo(720 - 1044, 6);
    expect(wide.pullBack).toBeCloseTo(1, 1);
    const small = framing(390, 844, [0, 480, 390, 790]);
    expect(small.offsetY).toBeLessThan(0);
    expect(small.pullBack).toBeGreaterThan(1.5);
  });

  it("fits a short wide space by its height and a tall narrow one by its width", () => {
    // A phone's space under Play: 375 by 243 px on an 812 px screen.
    const slot = framing(375, 812, [0, 300, 375, 543]);
    expect(slot.pullBack).toBeCloseTo(0.92 / (243 / 812), 2);
    // A narrow column, half the reference's width at full height.
    const column = framing(800, 900, [404, 0, 800, 831]);
    expect(column.pullBack).toBeCloseTo(0.88 / (396 / 900), 2);
  });

  it("frames the whole screen when there is no text", () => {
    expect(framing(1000, 800, null)).toEqual({
      offsetX: 0,
      offsetY: 0,
      pullBack: expect.any(Number),
    });
  });
});
