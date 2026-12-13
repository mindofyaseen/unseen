/**
 * The table the world stands on (ADR-043): a dark field of raised dots in a regular grid, like
 * Braille paper seen in low light. It brightens softly under the active station and fades into
 * the dark toward the edges.
 */
export const dotFieldVertex = /* glsl */ `
  varying vec2 vXZ;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vXZ = world.xz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const dotFieldFragment = /* glsl */ `
  uniform vec2 uActive;
  uniform float uGlow;
  uniform vec3 uInk;
  uniform vec3 uPaper;
  uniform vec3 uWarm;
  varying vec2 vXZ;

  void main() {
    vec2 cell = fract(vXZ / 0.7) - 0.5;
    float dotMask = smoothstep(0.11, 0.07, length(cell));
    float fade = smoothstep(44.0, 8.0, length(vXZ * vec2(0.8, 1.6)));
    float pool = exp(-pow(distance(vXZ, uActive) / 7.0, 2.0)) * uGlow;
    vec3 color = uInk + uPaper * dotMask * (0.012 + 0.05 * pool) * fade + uWarm * pool * 0.012;
    gl_FragColor = vec4(color, 1.0);
    // Linear to sRGB, so the dark table matches the page behind it exactly.
    #include <colorspace_fragment>
  }
`;
