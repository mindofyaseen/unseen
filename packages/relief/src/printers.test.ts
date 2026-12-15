import { describe, expect, it } from "vitest";
import { DEFAULT_HEIGHTS, PRINTER_PRESETS, presetHeights, slicerConfig, snapHeights } from "./index";

describe("printer presets (F32)", () => {
  it("snaps every height to whole layers, never below one", () => {
    const h = snapHeights(DEFAULT_HEIGHTS, 0.2);
    expect(h.braille).toBe(0.8);
    expect(h.texture).toBe(0.6);
    expect(snapHeights({ ...DEFAULT_HEIGHTS, texture: 0.01 }, 0.2).texture).toBe(0.2);
    for (const p of PRINTER_PRESETS)
      for (const v of Object.values(presetHeights(p))) expect(Math.abs(v / p.layerMm - Math.round(v / p.layerMm))).toBeLessThan(1e-6);
  });
  it("writes a slicer config with no supports for FDM presets", () => {
    const fine = PRINTER_PRESETS.find((p) => p.id === "fdm-fine")!;
    const ini = slicerConfig(fine);
    expect(ini).toContain("layer_height = 0.12");
    expect(ini).toContain("support_material = 0");
    expect(ini.startsWith("# Unseen relief")).toBe(true);
  });
});
