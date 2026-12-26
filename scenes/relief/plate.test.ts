import { describe, expect, it } from "vitest";
import { assertTactileDoc } from "@unseen/tactile-schema";
import { fixtures } from "@unseen/tactile-schema/fixtures";
import { buildPlate, pointOnPlate } from "./plate";

const doc = assertTactileDoc(structuredClone(fixtures.parabola));

describe("relief plate (ADR-042)", () => {
  const plate = buildPlate(doc);

  it("is the printable 170 by 130 mm plate, centred, flat and raised upward", () => {
    expect(plate.triangles).toBeGreaterThan(100);
    expect(plate.size[0]).toBeCloseTo(17, 1);
    expect(plate.size[2]).toBeCloseTo(13, 1);
    const box = plate.geometry.boundingBox!;
    expect(box.min.x).toBeCloseTo(-8.5, 1);
    expect(box.max.x).toBeCloseTo(8.5, 1);
    expect(box.min.y).toBeGreaterThanOrEqual(-0.001);
    expect(box.max.y).toBeGreaterThan(0.2);
  });

  it("tells every face how high the thing it belongs to stands", () => {
    const at = plate.geometry.getAttribute("position");
    const top = plate.geometry.getAttribute("aTop");
    const facing = plate.geometry.getAttribute("normal");
    const walls = new Set<string>();
    for (let i = 0; i < at.count; i += 3) {
      const highest = Math.max(at.getY(i), at.getY(i + 1), at.getY(i + 2));
      for (const k of [i, i + 1, i + 2])
        expect(top.getX(k)).toBeCloseTo(highest, 5);
      if (Math.abs(facing.getY(i)) < 0.5) walls.add(highest.toFixed(2));
    }
    // The base, Braille, the axes and ticks, the mark for the right way up, the curve and its key points.
    expect([...walls].sort()).toEqual([
      "0.20",
      "0.27",
      "0.28",
      "0.30",
      "0.32",
      "0.36",
    ]);
  });

  it("places diagram points inside the plate, with larger y further from the viewer", () => {
    const { x, y } = doc.space;
    const low = pointOnPlate(plate, doc, [x.min, y.min]);
    const high = pointOnPlate(plate, doc, [x.max, y.max]);
    expect(low[0]).toBeLessThan(high[0]);
    expect(high[1]).toBeLessThan(low[1]);
    for (const v of [...low, ...high]) expect(Math.abs(v)).toBeLessThan(8.5);
  });

  it("keeps points outside the diagram's range on the edge of the plot", () => {
    const { x, y } = doc.space;
    const far = pointOnPlate(plate, doc, [x.max * 10, y.max * 10]);
    const edge = pointOnPlate(plate, doc, [x.max, y.max]);
    expect(far[0]).toBeCloseTo(edge[0], 6);
    expect(far[1]).toBeCloseTo(edge[1], 6);
  });
});
