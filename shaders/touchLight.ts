import type { Color, Vector2, WebGLProgramParametersWithUniforms } from "three";
import { NOISE_GLSL } from "@/scenes/studio/materials";

/**
 * "Touch light" (ADR-042, ADR-046): a warm light follows the sound cursor across the relief plate
 * the way a fingertip follows a tactile line. What a blind student hears, a sighted visitor sees
 * lit up in the same place. Injected into the plate's physically based ceramic material, so the
 * studio lighting and the touch light share one surface.
 *
 * Uniforms: uTouch (plate x, z of the cursor), uStrength (0 idle, 1 exploring), uLevel (the
 * tone's loudness, 0 to 1), uTime (seconds; frozen when motion is reduced), uBase (plate top).
 */
export type TouchUniforms = {
  uTouch: { value: Vector2 };
  uStrength: { value: number };
  uLevel: { value: number };
  uTime: { value: number };
  uBase: { value: number };
  uWarm: { value: Color };
};

const HEAD = /* glsl */ `
  uniform vec2 uTouch;
  uniform float uStrength;
  uniform float uLevel;
  uniform float uTime;
  uniform float uBase;
  uniform vec3 uWarm;
  varying vec3 vPlate;
  float plateRaised() { return smoothstep(uBase + 0.005, uBase + 0.06, vPlate.y); }
`;

export function injectTouchLight(shader: WebGLProgramParametersWithUniforms, uniforms: TouchUniforms): void {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vPlate;")
    // Plate space, not world space: the plate can be moved and scaled as a whole.
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvPlate = position;");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n${HEAD}\n${NOISE_GLSL}`)
    // Raised features are a touch lighter than the base, as cast resin is where it is thicker.
    .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb *= 0.84 + 0.2 * plateRaised();")
    // Fine variation in roughness so the rim lights break up across the surface.
    .replace(
      "#include <roughnessmap_fragment>",
      "#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * (0.8 + 0.28 * vnoise(vPlate * 6.0) + 0.12 * vnoise(vPlate * 40.0)), 0.05, 1.0);",
    )
    .replace(
      "#include <emissivemap_fragment>",
      /* glsl */ `#include <emissivemap_fragment>
      {
        float d = distance(vPlate.xz, uTouch);
        float raised = plateRaised();
        float pool = exp(-d * d * 1.6) * uStrength;
        float ring = exp(-pow((d - 0.35 - 0.15 * uLevel - 0.04 * sin(uTime * 2.0)) * 9.0, 2.0));
        totalEmissiveRadiance += uWarm * (pool * (0.18 + 0.6 * raised) + ring * uStrength * (0.15 + 0.35 * uLevel));
      }`,
    )
    // Fade the plate's far edges into the dark stage.
    .replace("#include <dithering_fragment>", "gl_FragColor.rgb *= smoothstep(12.0, 5.0, length(vPlate.xz));\n#include <dithering_fragment>");
}
