import { describe, expect, it } from "vitest";
import { MAX_RENDER_PIXELS, demote, pixelRatioFor, tierFromGpu } from "./tier";

describe("device tiers", () => {
  it("sends software rendering to the still version", () => {
    expect(
      tierFromGpu(
        "ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero)), SwiftShader driver)",
        { mobile: false },
      ),
    ).toBe(0);
    expect(
      tierFromGpu("llvmpipe (LLVM 15.0.7, 256 bits)", { mobile: false }),
    ).toBe(0);
  });

  it("reads Apple, NVIDIA and AMD as tier 3, integrated as tier 2, phones as tier 1", () => {
    expect(
      tierFromGpu(
        "ANGLE (Apple, ANGLE Metal Renderer: Apple M2, Unspecified Version)",
        { mobile: false },
      ),
    ).toBe(3);
    expect(
      tierFromGpu(
        "ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)",
        { mobile: false },
      ),
    ).toBe(3);
    expect(
      tierFromGpu(
        "ANGLE (AMD, AMD Radeon RX 6600 Direct3D11 vs_5_0 ps_5_0, D3D11)",
        { mobile: false },
      ),
    ).toBe(3);
    expect(
      tierFromGpu(
        "ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)",
        { mobile: false },
      ),
    ).toBe(2);
    expect(tierFromGpu("Apple GPU", { mobile: true })).toBe(1);
  });

  it("demotes one tier after a slow start, never below 1", () => {
    expect(demote(3, 30)).toBe(2);
    expect(demote(3, 16)).toBe(3);
    expect(demote(1, 50)).toBe(1);
  });

  it("caps the render size on 4K and ultrawide screens", () => {
    expect(pixelRatioFor(1440, 900, 2, 2)).toBe(2);
    const r = pixelRatioFor(3840, 2160, 1, 2);
    expect(3840 * 2160 * r * r).toBeLessThanOrEqual(MAX_RENDER_PIXELS + 1);
  });
});
