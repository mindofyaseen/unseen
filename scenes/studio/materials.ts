import type { WebGLProgramParametersWithUniforms } from "three";

/**
 * Tactile surfaces (ADR-046). Real tactile graphics are made of matte ceramic-like resin and
 * anodized metal, so the scenes use physically based materials tuned to read that way under the
 * studio rig, not flat colours.
 */

/** Matte ivory ceramic: the raised lines, Braille dots and models a student touches. */
export const CERAMIC = { color: "#d9d2c3", roughness: 0.6, metalness: 0, clearcoat: 0.3, clearcoatRoughness: 0.35 } as const;
/** Dark anodized metal: the plinths everything stands on. */
export const ANODIZED = { color: "#3b404c", roughness: 0.42, metalness: 0.55, clearcoat: 0.6, clearcoatRoughness: 0.18 } as const;
/** Brushed light metal: circuit nodes and small fittings. */
export const BRUSHED = { color: "#cfc8b8", roughness: 0.28, metalness: 1 } as const;

/** Cheap 3D value noise, shared by every surface that varies its roughness. */
export const NOISE_GLSL = /* glsl */ `
  float hash13(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
  }
  float vnoise(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(hash13(i), hash13(i + vec3(1, 0, 0)), f.x), mix(hash13(i + vec3(0, 1, 0)), hash13(i + vec3(1, 1, 0)), f.x), f.y),
      mix(mix(hash13(i + vec3(0, 0, 1)), hash13(i + vec3(1, 0, 1)), f.x), mix(hash13(i + vec3(0, 1, 1)), hash13(i + vec3(1, 1, 1)), f.x), f.y),
      f.z);
  }
`;

/**
 * Adds subtle roughness variation (two octaves of noise in object space) to a standard or
 * physical material, so highlights break up the way they do on a real cast or machined surface.
 * Needs no UVs, so it works on the STL plate and on instanced dots alike.
 */
export function microRoughness(shader: WebGLProgramParametersWithUniforms): void {
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec3 vObj;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvObj = position;");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", `#include <common>\nvarying vec3 vObj;\n${NOISE_GLSL}`)
    .replace(
      "#include <roughnessmap_fragment>",
      "#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor * (0.78 + 0.3 * vnoise(vObj * 7.0) + 0.14 * vnoise(vObj * 31.0)), 0.04, 1.0);",
    );
}
