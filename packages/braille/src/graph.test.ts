import { describe, expect, it } from "vitest";
import { brailleGraph } from "./graph";

const dots = (ch: string) => ch.charCodeAt(0) - 0x2800;

describe("brailleGraph", () => {
  it("draws a rising line from the bottom row to the top row", () => {
    const g = brailleGraph([0, 1, 2, 3], { cells: 2, yMin: 0, yMax: 3 });
    expect(g).toHaveLength(2);
    expect(dots(g[0]!)).toBe(0x40 | 0x20); // dot 7 (left, bottom), dot 6 (right, third row)
    expect(dots(g[1]!)).toBe(0x02 | 0x08); // dot 2 (left, second row), dot 4 (right, top)
  });

  it("fills the cursor column and leaves gaps empty", () => {
    const g = brailleGraph([0, Number.NaN, 0, 0], { cells: 2, yMin: 0, yMax: 1, cursor: 3 });
    expect(dots(g[0]!)).toBe(0x40); // the gap leaves the right column empty
    expect(dots(g[1]!)).toBe(0x40 | 0x08 | 0x10 | 0x20 | 0x80);
  });

  it("is one Unicode Braille line of the asked width", () => {
    const g = brailleGraph(Array.from({ length: 80 }, (_, i) => Math.sin(i / 10)));
    expect(g).toHaveLength(40);
    expect(/^[\u2800-\u28FF]+$/.test(g)).toBe(true);
  });
});
