import type { Color, Vector2, WebGLProgramParametersWithUniforms } from "three";
import { NOISE_GLSL } from "@/scenes/studio/materials";

/**
 * The relief plate's surface shader (ADR-042, ADR-046, ADR-047), injected into its physically
 * based ceramic material, so the studio lighting and these effects share one surface.
 *
 * - Touch light: a warm pool follows the sound cursor, the way a fingertip follows a line.
 * - Acoustic ripples: waves spread from the cursor and from where it was a moment ago; the two
 *   interfere while the cursor moves. Wavelength and speed follow the pitch, brightness the
 *   loudness, colour moves from amber (low) to cyan (high).
 * - Fresnel rim: steep walls of raised lines glow cyan at grazing angles, more near the cursor
 *   and more on steep parts of the curve.
 * - Micro displacement: raised features lift by a fraction of a millimetre with the waves.
 *
 * Uniforms: uTouch and uTouchPrev (plate x, z), uStrength (0 idle, 1 exploring), uLevel
 * (loudness), uPitch and uSlope (0 to 1), uTime (seconds; frozen when motion is reduced), uBase
 * (plate top), uWarm and uCool.
 */
export type TouchUniforms = {
  uTouch: { value: Vector2 };
  uTouchPrev: { value: Vector2 };
  uStrength: { value: number };
  uLevel: { value: number };
  uPitch: { value: number };
  uSlope: { value: number };
  uTime: { value: number };
  uBase: { value: number };
  uWarm: { value: Color };
  uCool: { value: Color };
};

const SHARED = /* glsl */ `
  uniform vec2 uTouch;
  uniform vec2 uTouchPrev;
  uniform float uStrength;
  uniform float uLevel;
  uniform float uPitch;
  uniform float uSlope;
  uniform float uTime;
  uniform float uBase;
  varying vec3 vPlate;
  varying vec3 vPlateNormal;

  float raisedAt(float y) { return smoothstep(uBase + 0.005, uBase + 0.06, y); }

  // Two point sources, the cursor now and a moment ago: their waves add and cancel.
  float acoustic(vec2 p) {
    float k = mix(7.0, 20.0, uPitch);
    float w = mix(3.0, 9.0, uPitch);
    float d1 = distance(p, uTouch);
    float d2 = distance(p, uTouchPrev);
    float a = sin(k * d1 - w * uTime) * exp(-d1 * 0.45) + 0.8 * sin(k * d2 - w * uTime) * exp(-d2 * 0.45);
    return a * uStrength;
  }
`;

export function injectTouchLight(shader: WebGLProgramParametersWithUniforms, uniforms: TouchUniforms): void {
  Object.assign(shader.uniforms, uniforms);
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", `#include <common>\n${SHARED}`)
    .replace(
      "#include <begin_vertex>",
      /* glsl */ `#include <begin_vertex>
      // Plate space, not world space: the plate can be moved and scaled as a whole.
      vPlate = position;
      vPlateNormal = normal;
      transformed.y += raisedAt(position.y) * acoustic(position.xz) * (0.01 + 0.03 * uLevel) * (0.5 + uSlope);`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\n${SHARED}\nuniform vec3 uWarm;\nuniform vec3 uCool;\n${NOISE_GLSL}`)
    // Raised features are a touch lighter than the base, as cast resin is where it is thicker.
    // Wave troughs shade the surface a little, so the interference pattern reads on bright ceramic.
    .replace(
      "#include <color_fragment>",
      "#include <color_fragment>\ndiffuseColor.rgb *= (0.84 + 0.2 * raisedAt(vPlate.y)) * (1.0 - 0.16 * smoothstep(0.3, 1.0, -acoustic(vPlate.xz)));",
    )
    .replace(
      "#include <roughnessmap_fragment>",
      "#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * (0.8 + 0.28 * vnoise(vPlate * 6.0) + 0.12 * vnoise(vPlate * 40.0)), 0.05, 1.0);",
    )
    .replace(
      "#include <emissivemap_fragment>",
      /* glsl */ `#include <emissivemap_fragment>
      {
        float d = distance(vPlate.xz, uTouch);
        float raised = raisedAt(vPlate.y);
        // Touch light: the warm pool and a ring that breathes with loudness.
        float pool = exp(-d * d * 1.6) * uStrength;
        float ring = exp(-pow((d - 0.35 - 0.15 * uLevel - 0.04 * sin(uTime * 2.0)) * 9.0, 2.0));
        totalEmissiveRadiance += uWarm * (pool * (0.18 + 0.6 * raised) + ring * uStrength * (0.15 + 0.35 * uLevel));
        // Acoustic ripples: only the crests light up, so the bands stay crisp.
        float crest = smoothstep(0.45, 1.0, acoustic(vPlate.xz));
        totalEmissiveRadiance += mix(uWarm, uCool, uPitch) * crest * (0.3 + 0.8 * uLevel) * (0.5 + 0.5 * raised);
        // Fresnel rim on steep relief walls, strongest near the cursor on a steep curve.
        float facing = abs(dot(normalize(normal), normalize(vViewPosition)));
        float fresnel = pow(1.0 - clamp(facing, 0.0, 1.0), 2.0);
        float steep = smoothstep(0.35, 0.95, 1.0 - abs(normalize(vPlateNormal).y)) * raised;
        float near = exp(-d * d * 0.35) * uStrength;
        totalEmissiveRadiance += uCool * fresnel * steep * (0.15 + (0.8 + 1.6 * uSlope) * near);
      }`,
    )
    // Fade the plate's far edges into the dark stage.
    .replace("#include <dithering_fragment>", "gl_FragColor.rgb *= smoothstep(12.0, 5.0, length(vPlate.xz));\n#include <dithering_fragment>");
}
