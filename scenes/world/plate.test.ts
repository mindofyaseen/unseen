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
