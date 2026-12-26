import { describe, expect, it } from "vitest";
import { FIELD, FIELD_IDS, fieldCenter } from "./director";
import { buildField } from "./field";

let seed = 1;
const random = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

describe("Learn field", () => {
  const { positions, index } = buildField(400, 0.2, random);

  it("builds all five real diagrams", () => {
    const found = new Set(index);
    expect([...found].sort()).toEqual(FIELD_IDS.map((_, k) => k));
  });

  it("keeps every point near its own diagram, on or above the desk", () => {
    for (let i = 0; i < index.length; i++) {
      const [cx, cz] = fieldCenter(index[i]!);
      const x = positions[i * 3]!;
      const y = positions[i * 3 + 1]!;
      const z = positions[i * 3 + 2]!;
      expect(Math.abs(x - cx)).toBeLessThanOrEqual(FIELD.width / 2 + 0.01);
      expect(Math.abs(z - cz)).toBeLessThanOrEqual(FIELD.width / 2 + 0.01);
      expect(y).toBeGreaterThanOrEqual(0.2);
    }
  });
});
