import { describe, expect, it } from "vitest";
import { sectionBeingRead } from "./reading";

/** Six headings 600 px apart, seen from a window of 800 px that has scrolled `y` px down. */
const at = (y: number) => [500, 1100, 1700, 2300, 2900, 3500].map((t) => t - y);
const read = (
  y: number,
  more: Partial<Parameters<typeof sectionBeingRead>[0]> = {},
) => sectionBeingRead({ tops: at(y), height: 800, atEnd: false, ...more });

describe("the section being read", () => {
  it("is none before the first heading reaches the upper quarter", () => {
    expect(read(0)).toBe(-1);
    expect(read(299)).toBe(-1);
  });
  it("changes when a heading crosses the upper quarter, at the same place both ways", () => {
    const down = [300, 899, 900, 1500, 2100].map((y) => read(y));
    const up = [2100, 1500, 900, 899, 300].map((y) => read(y));
    expect(down).toEqual([0, 0, 1, 2, 3]);
    expect(up).toEqual([...down].reverse());
  });
  it("stays the same all through a long section", () => {
    expect(read(1500)).toBe(2);
    expect(read(2099)).toBe(2);
  });
  it("is the last one at the end of the page, however short it is", () => {
    expect(read(2850)).toBe(4);
    expect(read(2850, { atEnd: true })).toBe(5);
  });
  it("is the heading with the focus when the page ends before it can come up", () => {
    expect(read(2500, { atEnd: true, focused: 4 })).toBe(4);
    expect(read(2500, { atEnd: true, focused: 5 })).toBe(5);
  });
  it("does not follow a focus that is out of sight, or one above the end", () => {
    expect(read(2850, { atEnd: true, focused: 1 })).toBe(5);
    expect(read(900, { focused: 5 })).toBe(1);
  });
});
