import { describe, expect, it } from "vitest";
import type { PageItem, TactilePage } from "@unseen/braille";
import { filmDoc } from "../film/director";
import { buildPlate, MM_PER_UNIT } from "./plate";
import {
  LINE_HEIGHT,
  REACH,
  ridgeField,
  type RidgeField,
} from "./ridgeField";

/**
 * The distance stored for a place on the page (in mm from its top left corner), read as the graphics card
 * reads it, between the four nearest texels. Channel 0 is the lines, 1 is everything raised.
 */
function read(
  { data, width, height }: RidgeField,
  page: Pick<TactilePage, "widthMm" | "heightMm">,
  [x, y]: [number, number],
  channel: 0 | 1,
): number {
  const u = (x / page.widthMm) * width - 0.5;
  const v = (y / page.heightMm) * height - 0.5;
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const texel = (a: number, b: number) =>
    data[
      (Math.min(height - 1, Math.max(0, b)) * width +
        Math.min(width - 1, Math.max(0, a))) *
        2 +
        channel
    ]! / 255;
  const row = (b: number) =>
    texel(i, b) + (texel(i + 1, b) - texel(i, b)) * (u - i);
  const stored = row(j) + (row(j + 1) - row(j)) * (v - j);
  return (REACH[0] + stored * (REACH[1] - REACH[0])) * MM_PER_UNIT;
}

const page = (...items: PageItem[]): TactilePage => ({
  title: "Test",
  widthMm: 60,
  heightMm: 40,
  items,
});
const line = (more: Partial<PageItem> = {}): PageItem =>
  ({
    kind: "line",
    role: "data",
    style: "solid",
    width: 1.6,
    points: [
      [10, 20],
      [50, 20],
    ],
    ...more,
  }) as PageItem;

describe("how far a place on the plate is from what is raised", () => {
  it("is measured from the edge of the line, inside it and outside", () => {
    const p = page(line());
    const field = ridgeField(p);
    for (const [y, away] of [
      [20.5, -0.3],
      [20.8, 0],
      [21.8, 1],
      [18.2, 1],
      [23.3, 2.5],
    ] as const)
      expect(read(field, p, [30, y], 0), `at ${y} mm`).toBeCloseTo(away, 1);
  });

  it("knows the drawing's own lines from axes, ticks and Braille", () => {
    const p = page(line({ role: "axis" } as Partial<PageItem>));
    const field = ridgeField(p);
    expect(read(field, p, [30, 20], 1)).toBeLessThan(-0.5);
    expect(read(field, p, [30, 20], 0)).toBeGreaterThan(2.9);
  });

  it("leaves the gaps of a dashed line bare", () => {
    const p = page(line({ style: "dashed" } as Partial<PageItem>));
    const field = ridgeField(p);
    // Dashes of 6 mm with gaps of 3 mm: the first gap runs from 16 to 19, less the round ends.
    expect(read(field, p, [13, 20], 0)).toBeLessThan(-0.5);
    expect(read(field, p, [17.5, 20], 0)).toBeGreaterThan(0.3);
  });

  it("follows a hollow dot, a filled shape and a closed line", () => {
    const p = page(
      { kind: "dot", role: "point", at: [12, 12], r: 3, hollow: true },
      {
        kind: "area",
        role: "orientation",
        points: [
          [40, 5],
          [52, 5],
          [52, 17],
        ],
      },
      line({
        closed: true,
        points: [
          [10, 28],
          [30, 28],
          [30, 36],
        ],
      } as Partial<PageItem>),
    );
    const field = ridgeField(p);
    expect(read(field, p, [12, 12], 1)).toBeGreaterThan(1.5);
    expect(read(field, p, [15, 12], 1)).toBeLessThan(-0.2);
    expect(read(field, p, [49, 8], 1)).toBeLessThan(-0.8);
    expect(read(field, p, [42, 13], 1)).toBeGreaterThan(1.5);
    // The side that closes the triangle, from its last corner back to its first.
    expect(read(field, p, [20, 32], 0)).toBeLessThan(-0.5);
  });

  it("lies under the very lines of the file you print", () => {
    const { geometry, layout } = buildPlate(filmDoc());
    const { widthMm, heightMm } = layout.graphic;
    const field = ridgeField(layout.graphic);
    const at = geometry.getAttribute("position");
    const facing = geometry.getAttribute("normal");
    let tops = 0;
    for (let i = 0; i < at.count; i += 3) {
      const [y0, y1, y2] = [at.getY(i), at.getY(i + 1), at.getY(i + 2)];
      if (facing.getY(i) < 0.99 || Math.min(y0, y1, y2) < 0.21) continue;
      tops++;
      const mid = (v: (k: number) => number) =>
        (v(i) + v(i + 1) + v(i + 2)) / 3;
      const place: [number, number] = [
        mid((k) => at.getX(k)) * MM_PER_UNIT + widthMm / 2,
        mid((k) => at.getZ(k)) * MM_PER_UNIT + heightMm / 2,
      ];
      const isLine = y0 - 0.2 >= LINE_HEIGHT;
      expect(read(field, layout.graphic, place, 1)).toBeLessThan(0.05);
      if (isLine)
        expect(read(field, layout.graphic, place, 0)).toBeLessThan(0.05);
    }
    expect(tops).toBeGreaterThan(300);
  });
});
