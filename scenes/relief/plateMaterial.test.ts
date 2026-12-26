import { describe, expect, it } from "vitest";
import { Color } from "three";
import { pigment } from "./plateMaterial";

/** What three's NeutralToneMapping does to a colour that is not a highlight. */
function toneMapped({ r, g, b }: Color): Color {
  const low = Math.min(r, g, b);
  const lost = low < 0.08 ? low - 6.25 * low * low : 0.04;
  return new Color(r - lost, g - lost, b - lost);
}

describe("the plate's pigments", () => {
  it("come out of the film's light and tone mapping as the design system's colours", () => {
    for (const hex of ["#283cb6", "#1e318d", "#141932", "#07080c", "#8fa6ff"]) {
      const lit = pigment(hex, { light: 1.7, toned: true }).multiplyScalar(1.7);
      expect(`#${toneMapped(lit).getHexString()}`).toBe(hex);
    }
  });

  it("are the design system's colours where nothing is tone mapped", () => {
    const plain = pigment("#283cb6", { light: 1, toned: false });
    expect(`#${plain.getHexString()}`).toBe("#283cb6");
  });
});
