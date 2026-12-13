import { describe, expect, it } from "vitest";
import { chooseTier, TIER_SETTINGS } from "./quality";

describe("chooseTier (ADR-042)", () => {
  it("falls back to a still picture with no WebGL or when saving data", () => {
    expect(chooseTier({ webgl: false })).toBe(0);
    expect(chooseTier({ webgl: true, saveData: true, cores: 16 })).toBe(0);
  });

  it("keeps phones and small machines light", () => {
    expect(chooseTier({ webgl: true, coarsePointer: true, cores: 8 })).toBe(1);
    expect(chooseTier({ webgl: true, deviceMemory: 4, cores: 8 })).toBe(1);
    expect(chooseTier({ webgl: true, cores: 4 })).toBe(1);
  });

  it("gives laptops and desktops the full stage", () => {
    expect(chooseTier({ webgl: true, deviceMemory: 8, cores: 8 })).toBe(2);
    expect(chooseTier({ webgl: true })).toBe(2);
  });

  it("never asks a smaller tier for more pixels", () => {
    expect(TIER_SETTINGS[1].dpr[1]).toBeLessThan(TIER_SETTINGS[2].dpr[1]);
  });
  it("uses the still picture under forced colours", () => {
    expect(chooseTier({ webgl: true, forcedColors: true })).toBe(0);
  });
});
