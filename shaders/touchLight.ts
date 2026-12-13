/**
 * "Touch light" (ADR-042): the relief plate is lit like raised paper in a dark room, and a warm
 * light follows the sound cursor the way a fingertip follows a tactile line. What a blind
 * student hears, a sighted visitor sees lit up in the same place.
 *
 * Uniforms: uTouch (plate x, z of the cursor), uStrength (0 idle, 1 exploring), uLevel (the
 * tone's loudness, 0 to 1), uTime (seconds; frozen when motion is reduced), uBase (plate top).
 */
export const touchLightVertex = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vNormal;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    // Plate space, not world space: the plate can be moved and scaled as a whole.
    vWorld = position;
    vNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const touchLightFragment = /* glsl */ `
  uniform vec2 uTouch;
  uniform float uStrength;
  uniform float uLevel;
  uniform float uTime;
  uniform float uBase;
  uniform vec3 uPaper;
  uniform vec3 uWarm;
  varying vec3 vWorld;
  varying vec3 vNormal;

  void main() {
    vec3 n = normalize(vNormal);
    // A low raking light, the way tactile graphics are photographed: raised lines cast and catch.
    vec3 rake = normalize(vec3(-0.75, 0.45, -0.35));
    float diffuse = max(dot(n, rake), 0.0);
    float sky = 0.5 + 0.5 * n.y;
    float raised = smoothstep(uBase + 0.005, uBase + 0.06, vWorld.y);
    vec3 color = uPaper * (0.10 + 0.55 * diffuse + 0.18 * sky);
    color += uPaper * raised * 0.12;

    // The touch light: a soft pool around the cursor, strongest on raised features.
    float d = distance(vWorld.xz, uTouch);
    float pool = exp(-d * d * 1.6) * uStrength;
    vec3 toLight = normalize(vec3(uTouch.x, uBase + 1.2, uTouch.y) - vWorld);
    float lit = max(dot(n, toLight), 0.0);
    color += uWarm * pool * (0.35 + 0.9 * lit) * (0.6 + 0.4 * raised);

    // A faint ring that breathes with the tone's loudness.
    float ring = exp(-pow((d - 0.35 - 0.15 * uLevel - 0.04 * sin(uTime * 2.0)) * 9.0, 2.0));
    color += uWarm * ring * uStrength * (0.15 + 0.35 * uLevel);

    // Fade the plate's edges into the dark room.
    float vignette = smoothstep(11.0, 4.0, length(vWorld.xz));
    gl_FragColor = vec4(color * vignette, 1.0);
  }
`;
