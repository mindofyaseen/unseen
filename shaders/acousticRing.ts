/**
 * The sound ring (ADR-047): a flat disc over the cursor where rings of sound travel outward.
 * More rings and faster at high pitch, brighter when loud, amber at low pitch and cyan at high,
 * with a crisp rim at the edge. Drawn additively, so it reads as light, not as a solid object.
 *
 * Uniforms: uTime (frozen when motion is reduced), uGain and uPitch (0 to 1), uWarm, uCool.
 */
export const acousticRingVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const acousticRingFragment = /* glsl */ `
  uniform float uTime;
  uniform float uGain;
  uniform float uPitch;
  uniform vec3 uWarm;
  uniform vec3 uCool;
  varying vec2 vUv;

  void main() {
    float r = length(vUv * 2.0 - 1.0);
    if (r > 1.0) discard;
    float k = mix(12.0, 30.0, uPitch);
    float w = mix(4.0, 12.0, uPitch);
    float bands = pow(0.5 + 0.5 * sin(k * r - w * uTime), 6.0);
    float body = smoothstep(1.0, 0.7, r) * smoothstep(0.05, 0.25, r);
    float rim = exp(-pow((r - 0.92) * 16.0, 2.0));
    vec3 color = mix(uWarm, uCool, uPitch);
    float energy = bands * body * (0.25 + 0.75 * uGain) + rim * (0.5 + 0.5 * uGain);
    gl_FragColor = vec4(color * energy * 1.4, energy);
  }
`;
