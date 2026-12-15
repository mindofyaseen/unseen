import { describe, expect, it } from "vitest";
import { DEVICE_PRESETS, brfPageSize, keyToBrf, presetBrfSize, toAsciiBraille } from "./devices";

describe("embosser and swell presets (F32)", () => {
  it("maps Unicode Braille to North American ASCII Braille", () => {
    expect(toAsciiBraille("⠁⠃⠉⠂⠄⠠⠼⠀")).toBe("ABC1',# ");
    expect(toAsciiBraille("⣿")).toBe("=");
  });
  it("sizes BRF pages from the paper", () => {
    expect(brfPageSize(279.4, 292.1)).toEqual({ cells: 40, lines: 26 });
    expect(presetBrfSize("text-a4")).toEqual({ cells: 29, lines: 27 });
  });
  it("writes the key as BRF pages with CR LF lines and form feeds", () => {
    const key = Array.from({ length: 5 }, (_, i) => ({ key: String(i), print: `Entry ${i}`, braille: "⠁⠃⠉ ⠁⠃⠉ ⠁⠃⠉" }));
    const brf = keyToBrf("Map", key, { cells: 8, lines: 4 });
    expect(brf.split("\f").length).toBeGreaterThan(1);
    expect(brf).toContain("\r\n");
    expect(brf).not.toMatch(/[\u2800-\u28ff]/);
    for (const line of brf.replace(/\f/g, "").split("\r\n")) expect(line.length).toBeLessThanOrEqual(8);
  });
  it("leaves grey print off for graphics embossers and gives every preset advice", () => {
    for (const p of DEVICE_PRESETS) {
      expect(p.advice.length).toBeGreaterThan(20);
      if (p.kind === "graphics-embosser") expect(p.printText).toBe(false);
      if (p.kind === "text-embosser") expect(p.file).toBe("brf");
    }
  });
});
