import { LINE_HEIGHT, REACH } from "../relief/ridgeField";
import { SEARCH, classFunctionGlsl } from "./classroom";
import { HAND, HAND_SIZE, HAND_TURN, type Limb } from "./hand";
import { HOMING } from "./coda";

/**
 * GLSL for the Home film. Wavefronts: x, z, radius, strength in uWaves; rim width in uBands.
 *
 * Everything drawn as light or ink writes premultiplied colour (rgb is what it adds, a is how much it
 * covers), so one blend mode does both: light has no cover, ink and paper have all of theirs.
 */

export const MAX_WAVES = 32;

const waves = /* glsl */ `
uniform vec4 uWaves[${MAX_WAVES}];
uniform float uBands[${MAX_WAVES}];
uniform int uWaveCount;
`;

/** How much a wave lights a grain as it passes over it. */
const waveLight = /* glsl */ `
${waves}
float waveLight(vec2 p) {
  float sum = 0.0;
  for (int i = 0; i < ${MAX_WAVES}; i++) {
    if (i >= uWaveCount) break;
    vec4 w = uWaves[i];
    float d = distance(p, w.xy);
    float x = (d - w.z) / uBands[i];
    // Each wave fades with distance from its own source, wherever in the world it was sent.
    sum += exp(-x * x) * w.w * exp(-d / 40.0);
  }
  return sum;
}
`;

/**
 * The orange point's own light (PLAN 5b, "The light it carries"): x, z, strength and reach. It falls
 * off as light from a small lamp just above a sheet does.
 */
const lampLight = /* glsl */ `
uniform vec4 uLamp;
float besidePoint(vec2 p, float reach) {
  vec2 d = (p - uLamp.xy) / (uLamp.w * reach);
  return pow(1.0 + dot(d, d), -2.0);
}
float lampLight(vec2 p, float reach) { return uLamp.z * besidePoint(p, reach); }
`;

/**
 * The picture's own part of the screen, in device pixels: outside it the words have the page to
 * themselves. The line, a diagram and the class are composed inside it and fade across its edge, light and
 * dust fade well inside it (uFeather), so they end in no line. The print has its own rule (`besideWords`).
 */
const picture = /* glsl */ `
uniform vec4 uPicture;
uniform float uGap;
uniform float uFeather;
float inside(vec2 at, float before, float after) {
  vec2 a = smoothstep(uPicture.xy - before, uPicture.xy + after, at);
  vec2 b = 1.0 - smoothstep(uPicture.zw - after, uPicture.zw + before, at);
  return a.x * a.y * b.x * b.y;
}
float inPicture(vec2 at) { return inside(at, uGap, uGap); }
float inLight(vec2 at) { return inside(at, 0.0, uFeather); }
`;

/** How many pieces of text the film's printed page can have on it (Make has four). */
export const WORD_BOXES = 6;

export const particleVertex = /* glsl */ `
${waveLight}
${lampLight}
${picture}
uniform float uProgress;
uniform float uSpread;
uniform float uLift;
uniform float uSolid;
uniform float uLight;
uniform float uPixelRatio;
uniform vec2 uView;
uniform float uPxPerUnit;
uniform float uFocus;
uniform float uLens;
uniform float uPaperY;
uniform float uRidge;
uniform float uInk;
uniform float uFieldShow;
uniform float uTrailShow;
uniform float uPlayReach;
uniform float uPlayMix;
uniform vec4 uCursor;
attribute vec3 aOffset;
attribute float aKind;
attribute float aReveal;
attribute float aSeed;
varying vec4 vPaint;
varying float vBlur;

float touch(vec4 f, vec2 p) {
  vec2 d = p - f.xy;
  return f.z * exp(-dot(d, d) / (f.w * f.w));
}

void main() {
  // Four kinds of grain: 0 the parabola, 1 the dust, 2 the Learn field's diagrams, 3 the trail the
  // point draws from the plate to the class.
  float curve = 1.0 - step(0.5, aKind);
  float dust = step(0.5, aKind) * (1.0 - step(1.5, aKind));
  float trail = step(2.5, aKind);
  float field = step(1.5, aKind) * (1.0 - trail);
  vec3 p = position;
  // The shimmer and the drift follow scroll, never a clock: nothing moves unless you scroll.
  if (curve > 0.5) {
    // In ink the line is a printed stroke, as heavy as the design system's; in light it is a hair.
    // Only the grains on the line spread for it, never the few that have fallen beside it.
    float stroke = 0.024 * uInk * exp(-dot(aOffset.xz, aOffset.xz) * 12.0);
    p.xz += aOffset.xz * (uSpread + stroke) + vec2(sin(uProgress * 90.0 + aSeed * 40.0), cos(uProgress * 80.0 + aSeed * 31.0)) * 0.012 * uSpread;
    p.y = uPaperY + 0.004 + uRidge * uLift + abs(aOffset.y) * uSpread * 0.4;
  } else if (dust > 0.5) {
    p += aOffset * sin(uProgress * 9.0 + aSeed * 6.2831);
  } else {
    p += aOffset;
  }

  float press = touch(uCursor, p.xz) * curve;
  p.y -= 0.02 * press;

  float rim = waveLight(p.xz);
  // Revealed once the sound has passed: the parabola as the point travels it (by scroll, or by the
  // Play demo's sound), a diagram at its ping, the trail as the point draws it.
  float heard = max(smoothstep(aReveal, aReveal + 0.01, uProgress), curve * uPlayMix * smoothstep(aReveal, aReveal + 0.004, uPlayReach));
  // One diagram at a time: a page goes dark again as the point passes it and the next one answers.
  heard *= 1.0 - field * smoothstep(aReveal + 0.021, aReveal + 0.034, uProgress);
  // Just after the sound has passed, the trail is bright; it dries to a softer line further back.
  float fresh = trail * (1.0 - smoothstep(0.0, 0.05, uProgress - aReveal));
  float drawn = (curve + field) * heard * mix(0.5, 1.15, field) + trail * smoothstep(aReveal, aReveal + 0.002, uProgress) * mix(0.75, 1.35, fresh);
  float cool = rim * mix(0.22, 1.5, 1.0 - dust) + drawn;
  // The lamp warms the grains near it; the line it stands on glows most.
  float warm = lampLight(p.xz, 3.0) * mix(0.2, 0.6, 1.0 - dust);
  // The line of light becomes the solid plate; the field shows only while the point travels it.
  float present = (curve + dust) * (1.0 - uSolid) + field * uFieldShow + trail * uTrailShow;

  // Grains of pigment: no two the same size or quite the same colour.
  float a = fract(aSeed * 57.31);
  float b = fract(aSeed * 113.17);
  vec3 glow = mix(vec3(0.24, 0.35, 1.0), vec3(0.62, 0.72, 1.0), a * a) * mix(0.65, 1.25, b) * cool
    + vec3(1.0, 0.48, 0.24) * warm
    + vec3(1.0, 0.52, 0.26) * press * 1.65;
  vec3 ink = mix(vec3(0.022, 0.045, 0.47), vec3(0.95, 0.22, 0.07), clamp(press, 0.0, 1.0));
  // On paper there is no lamp: the grains of the line it would have warmed are printed, as far out as
  // the eye would see its light (the root: ink fades in what it covers, light in how bright it is).
  float printed = sqrt(besidePoint(p.xz, 3.0)) * curve * 0.9;
  float inkCover = clamp(rim * 1.2 + drawn * 1.3 + press + printed, 0.0, 1.0) * mix(1.0, 0.25, dust);

  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float z = -mv.z;
  // One lens, always focused on the point: a grain grows out of focus and keeps its energy, so near
  // and far grains go soft and faint instead of turning into discs.
  float sharp = clamp(0.0034 * uPxPerUnit / z, 0.9, 1.5) * mix(0.6, 1.35, b * b) * mix(1.0, 0.75, dust) * mix(1.0, 1.35, field + trail) * mix(1.0, 1.7, uInk);
  float blur = 15.0 * uLens * abs(1.0 - uFocus / z) * mix(1.0, 0.5, uInk);
  float size = sqrt(sharp * sharp + blur * blur);
  float energy = pow(sharp / size, 1.7);
  vBlur = clamp(blur / size, 0.0, 1.0);

  // The words keep their side of the screen.
  vec2 at = (gl_Position.xy / gl_Position.w * 0.5 + 0.5) * uView;
  float shown = present * energy * mix(inPicture(at), inLight(at), dust);
  vPaint = mix(vec4(glow * mix(1.0, 1.0 - uLight, dust), 0.0), vec4(ink * inkCover, inkCover), uInk) * shown;
  float seen = max(max(vPaint.r, vPaint.b), vPaint.a);
  // The soft edge of a sharp grain needs room; a blurred one is its own size.
  gl_PointSize = seen < 0.002 ? 0.0 : size * mix(1.6, 1.0, vBlur) * uPixelRatio;
}
`;

export const particleFragment = /* glsl */ `
varying vec4 vPaint;
varying float vBlur;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float grain = exp(-d * d * 4.0);
  float soft = 1.0 - smoothstep(0.55, 1.0, d);
  gl_FragColor = vPaint * mix(grain, soft, vBlur) * (1.0 - smoothstep(0.9, 1.0, d));
}
`;

export const ringVertex = /* glsl */ `
varying vec2 vXZ;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vXZ = world.xz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

/**
 * Sound on paper: each note's wave is light brushing over the sheet. A fine leading edge, a wake that
 * fades behind it, and the paper's fibres where it passes. The lamp's pool is the same light, warm.
 */
export const ringFragment = /* glsl */ `
${waves}
${lampLight}
${picture}
uniform sampler2D uFibre;
uniform float uLight;
uniform float uInk;
varying vec2 vXZ;

/** The leading edges (x) and the wakes (y) of every wave at a point on the paper. */
vec2 fronts(vec2 p) {
  vec2 sum = vec2(0.0);
  // How much paper one pixel covers, taken once: a derivative inside the loop would unroll it.
  vec2 across = dFdx(p);
  vec2 down = dFdy(p);
  for (int i = 0; i < ${MAX_WAVES}; i++) {
    if (i >= uWaveCount) break;
    vec4 w = uWaves[i];
    vec2 way = p - w.xy;
    float d = max(length(way), 1e-4);
    float x = d - w.z;
    float pixel = (abs(dot(way, across)) + abs(dot(way, down))) / d;
    // Never thinner than the screen can draw; a thinner line keeps its light, not its brightness.
    float line = 0.005 + 0.028 * uBands[i];
    float edge = max(line, pixel * 1.1);
    float wake = 0.04 + 0.7 * uBands[i];
    float ahead = exp(-(x * x) / (edge * edge));
    float gain = w.w * exp(-d / 40.0);
    sum += vec2(ahead * line / edge, x < 0.0 ? exp(x / wake) : ahead) * gain;
  }
  return sum;
}

void main() {
  vec2 f = fronts(vXZ);
  float fibre = mix(0.74, 1.26, texture2D(uFibre, vXZ * 0.62).r);
  vec3 sound = (vec3(0.50, 0.62, 1.0) * f.x * 0.46 + vec3(0.16, 0.24, 0.80) * f.y * 0.07) * fibre;
  // Orange light on warm white paper: close to the bead it is bright, further out a dim warm grey.
  vec3 lamp = vec3(1.0, 0.45, 0.27) * lampLight(vXZ, 1.2) * 0.085 * fibre;
  // Ink fades in what it covers, light in how bright it is, and lit paper is brighter than the screen can
  // show. The root of the light is as clear on paper as the light is in the dark.
  float ink = clamp(sqrt(f.x) * 0.9 + sqrt(f.y) * 0.16 * fibre, 0.0, 1.0);
  vec4 light = vec4((sound + lamp) * (1.0 - uLight), 0.0);
  gl_FragColor = mix(light, vec4(vec3(0.022, 0.045, 0.47) * ink, ink), uInk) * inLight(gl_FragCoord.xy);
}
`;

/**
 * The locator, shared by the film's point and the class's points (PLAN 5b, "The point"). What lies
 * under it decides what it is (`ground`: 0 night, 1 lit paper), never the clock:
 *
 * - In the dark it is a small lamp: a bead with a hotter heart and a crisp edge, a hairline of its own
 *   light (the paper gap, seen at night) and a soft light that falls away and never ends on an edge.
 * - On paper it is the design system's printed mark (Motion Guide, "Location and answer"): a flat
 *   orange disc, an ink rim and a paper gap (24, 3 and 3 px at hero scale, 8, 2 and 2 px in a small
 *   plot), with the soft shadow and the darker touch of "Contact", toward the lower right.
 *
 * Its size follows distance, so it shrinks with the scene. Drawn after tone mapping, so the swatches
 * are exact (sRGB). `px` is one screen pixel in CSS pixels, for a crisp edge at every pixel ratio.
 */
export const LOCATOR = {
  /** Disc radius in CSS pixels, close up and far away. */
  max: 12,
  min: 4,
  /** The sprite's half width, in disc radii: room for the light and the shadow. */
  reach: 3,
} as const;

const locator = /* glsl */ `
float discRadius(float dist, float scale) {
  return clamp(scale / dist, ${LOCATOR.min.toFixed(1)}, ${LOCATOR.max.toFixed(1)});
}

float within(float edge, float r, float px) {
  return 1.0 - smoothstep(edge - 0.6 * px, edge + 0.6 * px, r);
}

vec4 lamp(float r, float disc, float px) {
  vec3 orange = vec3(1.0, 0.443, 0.247);
  float k = r / disc;
  float bead = within(disc, r, px);
  vec3 body = mix(orange, vec3(1.0, 0.86, 0.66), 0.9 * exp(-k * k * 6.0));
  body = mix(body, vec3(0.86, 0.25, 0.09), 0.6 * smoothstep(0.62, 1.0, k));
  float past = max(0.0, k - 1.0);
  float glow = (0.30 * exp(-past * past * 7.0) + 0.13 * exp(-past * 2.1)) * (1.0 - smoothstep(1.9, ${LOCATOR.reach.toFixed(1)}, k));
  float hair = max(0.5 * px, 0.045 * disc);
  float line = within(hair, abs(r - disc * 1.52), px);
  vec3 light = mix(vec3(1.0, 0.34, 0.12), vec3(1.0, 0.60, 0.36), clamp(glow * 2.2, 0.0, 1.0)) * glow
    + vec3(1.0, 0.83, 0.70) * line * 0.5;
  return vec4(body * bead + light * (1.0 - bead), bead);
}

/** The width of the ink rim, and of the paper gap: 3 px at hero scale, 2 px in a small plot, less below. */
float ring(float disc) {
  return disc < 4.0 ? disc * 0.5 : mix(2.0, 3.0, clamp((disc - 4.0) / 8.0, 0.0, 1.0));
}

vec4 mark(vec2 d, float r, float disc, float px) {
  vec3 orange = vec3(1.0, 0.443, 0.247);
  vec3 ink = vec3(0.078, 0.098, 0.196);
  vec3 paper = vec3(0.988, 0.973, 0.937);
  float gap = disc + 2.0 * ring(disc);
  float rim = disc + ring(disc);
  vec3 paint = mix(paper, mix(ink, orange, within(disc, r, px)), within(rim, r, px));
  float cover = within(gap, r, px);
  float k = disc / 12.0;
  vec2 fall = vec2(3.0, 5.0) * k;
  float shade = 0.18 * (1.0 - smoothstep(gap - 4.0 * k, gap + 4.0 * k, length(d - fall)))
    + 0.12 * (1.0 - smoothstep(gap - 0.5 * k, gap + 1.0 * k, length(d - fall * 0.2)));
  shade *= 1.0 - cover;
  return vec4(paint * cover + ink * shade, cover + shade);
}

/** Premultiplied. found (0 to 1) closes a fine orange ring round a point that has found its place. */
vec4 locator(vec2 d, float disc, float ground, float found, float px) {
  float r = length(d);
  vec4 c = mix(lamp(r, disc, px), mark(d, r, disc, px), ground);
  float edge = disc + 2.0 * ring(disc);
  float halo = found * within(0.6, abs(r - edge - 2.0 - 5.0 * (1.0 - found)), px);
  return mix(c, vec4(1.0, 0.443, 0.247, 1.0), halo);
}
`;

export const pointVertex = /* glsl */ `
${locator}
uniform vec3 uPos;
uniform float uScale;
uniform float uGrow;
uniform float uPixelRatio;
varying float vDisc;
varying float vSize;
void main() {
  vec4 mv = viewMatrix * vec4(uPos, 1.0);
  gl_Position = projectionMatrix * mv;
  vDisc = discRadius(-mv.z, uScale) * uGrow;
  vSize = vDisc * ${(LOCATOR.reach * 2).toFixed(1)};
  gl_PointSize = vSize * uPixelRatio;
}
`;

export const pointFragment = /* glsl */ `
${locator}
uniform float uGround;
uniform float uShow;
uniform float uPixelRatio;
varying float vDisc;
varying float vSize;
void main() {
  gl_FragColor = locator((gl_PointCoord - 0.5) * vSize, vDisc, uGround, 0.0, 1.0 / uPixelRatio) * uShow;
}
`;

/** Injected into the plate's MeshStandardMaterial: relief lift, ink colours by height, light made solid. */
export const plateVertexHead = /* glsl */ `
uniform float uLift;
uniform float uPaperY;
uniform float uBrailleH;
uniform vec2 uPlateSize;
attribute float aTop;
varying float vTop;
varying vec3 vFace;
varying vec2 vPlateXZ;
`;

export const plateVertexBody = /* glsl */ `
#include <begin_vertex>
vTop = aTop - uPaperY;
vFace = normal;
vPlateXZ = position.xz;
float raised = position.y - uPaperY;
if (raised > 0.0005) {
  // Braille dots (0.7 mm high) rise one by one from left to right; every other feature lifts together.
  float braille = 1.0 - step(0.004, abs(raised - uBrailleH));
  float order = position.x / uPlateSize.x + 0.5;
  float dotLift = clamp(uLift * 1.8 - order * 0.8, 0.0, 1.0);
  transformed.y = uPaperY + raised * mix(uLift, dotLift, braille);
}
`;

export const plateFragmentHead = /* glsl */ `
${picture}
uniform vec4 uWords[${WORD_BOXES}];
// The page lies under its own words and slides under the film's rail: there it is plain, flat paper, piece
// by piece, a little further than they reach. Everywhere else the print is whole: half a Braille cell is
// another letter.
float besideWords(vec2 at) {
  float free = smoothstep(uPicture.y - 0.25 * uGap, uPicture.y, at.y);
  for (int i = 0; i < ${WORD_BOXES}; i++) {
    vec2 away = max(uWords[i].xy - at, at - uWords[i].zw);
    free *= smoothstep(0.25 * uGap, 0.5 * uGap, max(away.x, away.y));
  }
  return free;
}
uniform float uSolid;
uniform float uLift;
uniform vec2 uFrom;
uniform vec2 uPlateSize;
uniform vec3 uCobalt;
uniform vec3 uSide;
uniform vec3 uInk;
uniform vec3 uPaperColor;
uniform vec3 uEdge;
uniform sampler2D uRidge;
varying float vTop;
varying vec3 vFace;
varying vec2 vPlateXZ;
// How far a place is from the rim of the nearest line (x) and from the foot of anything raised (y).
vec2 ridge(vec2 at) {
  return textureLod(uRidge, at / uPlateSize + 0.5, 0.0).rg * ${(REACH[1] - REACH[0]).toFixed(3)} + ${REACH[0].toFixed(3)};
}
`;

export const plateColorBody = /* glsl */ `
#include <color_fragment>
// A face knows what it belongs to: the paper, an axis or a Braille dot (ink), or one of the drawing's own
// lines (cobalt, and a deeper cobalt on its sides).
float raised = step(0.01, vTop);
float line = step(${LINE_HEIGHT.toFixed(3)}, vTop);
float side = raised * (1.0 - step(0.6, vFace.y));
diffuseColor.rgb = mix(uPaperColor, mix(uInk, mix(uCobalt, uSide, side), line), raised);
// What stands on the paper is printed on it too, as wide as its foot: a Braille label can be read before
// its dots have risen, when they still lie in the paper's own plane.
vec2 edge = ridge(vPlateXZ);
float printed = max(raised, step(0.6, vFace.y) * (1.0 - smoothstep(-0.006, 0.006, edge.y)));
diffuseColor.rgb = mix(diffuseColor.rgb, edge.x < 0.0 ? uCobalt : uInk, printed * (1.0 - raised));
// Under the words neither its ink nor its relief shows, so the text reads on one colour (Design Plan,
// "Status and lighting").
float shown = besideWords(gl_FragCoord.xy);
diffuseColor.rgb = mix(uPaperColor, diffuseColor.rgb, shown);
// A front of light runs out from the point. The raised lines it has passed are solid and still glow
// just behind it, as the sound does; the paper fades in under them (a dither, as it is opaque).
float seam = 0.0;
if (uSolid < 1.0) {
  float far = min(distance(vPlateXZ, uFrom) / uPlateSize.x, 1.0);
  float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float front = 0.62 * far;
  float drawn = raised * smoothstep(0.0, 0.1, shown);
  if (mix(0.25 + 0.4 * far + 0.35 * dither, front, drawn) >= uSolid) discard;
  float behind = clamp((uSolid - front) / 0.14, 0.0, 1.0);
  seam = drawn * shown * smoothstep(0.0, 0.16, behind) * (1.0 - behind) * (1.0 - behind);
}
`;

/** Matte paper. Printed ink catches a little more light, and a line that has risen the most. */
export const plateRoughnessBody = /* glsl */ `
float roughnessFactor = mix(roughness, mix(0.64, 0.48, line * uLift), printed * shown);
`;

/**
 * The last third of a millimetre of a line's top leans outward, so the light finds a fine lip on the side
 * it comes from, and the sides of a line curve with it, without the edges between the file's flat faces.
 * Only the light knows: the shape stays the file you print.
 */
export const plateNormalBody = /* glsl */ `
#include <normal_fragment_maps>
float lip = 0.0;
if (line * uLift * shown > 0.05) {
  vec2 outward = normalize(vec2(
    ridge(vPlateXZ + vec2(0.04, 0.0)).x - ridge(vPlateXZ - vec2(0.04, 0.0)).x,
    ridge(vPlateXZ + vec2(0.0, 0.04)).x - ridge(vPlateXZ - vec2(0.0, 0.04)).x) + 1e-5);
  lip = (1.0 - side) * uLift * smoothstep(-0.034, 0.0, edge.x);
  // Where another line runs into this side the nearest edge is not its own: there it keeps its flat face.
  vec2 flatSide = normalize(vFace.xz + 1e-5);
  float curved = side * length(vFace.xz) * smoothstep(0.75, 0.9, dot(outward, flatSide));
  vec2 lean = outward * lip + (outward - flatSide) * curved;
  normal = normalize(normal + (viewMatrix * vec4(lean.x, 0.0, lean.y, 0.0)).xyz);
}
normal = normalize(mix(normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz), normal, shown));
`;

export const plateEmissiveBody = /* glsl */ `
#include <emissivemap_fragment>
totalEmissiveRadiance += uEdge * seam * 1.8;
`;

/**
 * The paper at the foot of what has risen (Motion Guide, "Contact"): a tight dark line where they touch,
 * and the shadow it throws away from the light, longer the lower the light stands. Read from the baked
 * distances, so it is the same soft shadow on every device.
 */
export const plateShadowBody = /* glsl */ `
#include <aomap_fragment>
float foot = (1.0 - raised) * step(0.6, vFace.y) * uLift * shown;
// Ink keeps its own colour: the light may only shine on the lip (Motion Guide, "Light balance").
reflectedLight.directSpecular *= mix(1.0, lip, printed);
if (foot > 0.0) {
  reflectedLight.indirectDiffuse *= 1.0 - 0.5 * foot * exp(-max(edge.y, 0.0) / 0.04);
  vec3 sun = transformDirectionByInverseViewMatrix(directionalLights[0].direction, viewMatrix);
  vec2 toLight = uLift * sun.xz / max(sun.y, 0.2);
  float thrown = 0.0;
  for (int i = 1; i <= 3; i++) {
    // Axes and Braille reach the first two of these heights above the paper, the lines all three.
    float high = 0.04 * float(i);
    vec2 away = ridge(vPlateXZ + toLight * high);
    thrown = max(thrown, 1.0 - smoothstep(-0.03, 0.02 + 0.5 * high, i < 3 ? away.y : away.x));
  }
  reflectedLight.directDiffuse *= 1.0 - foot * thrown;
}
`;

/** The printed sheet lies on the desk, 2 mm thick: it too has a shadow, away from the light. */
export const sheetShadeVertex = /* glsl */ `
varying vec2 vAt;
void main() {
  vAt = vec2(position.x, -position.y);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;
export const sheetShadeFragment = /* glsl */ `
${picture}
uniform vec2 uHalf;
uniform vec2 uAway;
uniform float uShow;
varying vec2 vAt;
float outside(vec2 at) {
  vec2 d = abs(at) - uHalf;
  return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0);
}
void main() {
  float beside = outside(vAt);
  float thrown = 0.5 * (1.0 - smoothstep(-0.14, 0.2, outside(vAt - uAway)));
  float touch = 0.3 * exp(-max(beside, 0.0) / 0.05);
  // Only beside the sheet: while the paper is still forming, nothing dark may show through it.
  gl_FragColor = vec4(vec3(0.0), max(thrown, touch) * smoothstep(-0.03, 0.0, beside) * uShow * inPicture(gl_FragCoord.xy));
}
`;

/** The graph's axes: strips on the paper, never thinner than the screen can draw. */
export const axesVertex = /* glsl */ `
uniform float uHalf;
attribute vec2 aAcross;
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position + vec3(aAcross.x, 0.0, aAcross.y) * uHalf, 1.0);
}
`;
export const axesFragment = /* glsl */ `
${picture}
uniform float uShow;
uniform float uInk;
void main() {
  vec4 light = vec4(vec3(0.34, 0.40, 0.62) * 0.2, 0.0);
  gl_FragColor = mix(light, vec4(vec3(0.007, 0.010, 0.032), 1.0) * 0.42, uInk) * uShow * inPicture(gl_FragCoord.xy);
}
`;

export const handVertex = /* glsl */ `
varying vec2 vAt;
void main() {
  // A quad lying on the paper: x to the right of the page, y toward the reader.
  vAt = vec2(position.x, -position.y);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const number = (v: number) => (Number.isInteger(v) ? v.toFixed(1) : String(v));
const limb = ([from, to, thin, thick]: Limb) =>
  `limb(p, vec2(${from.map(number).join(", ")}), vec2(${to.map(number).join(", ")}), ${number(thin)}, ${number(thick)})`;

/**
 * The shadow of the reader's hand (hand.ts), flat on the plate as Braille is read: the index finger leads
 * and the others lie beside it. Sharp and dark where the finger touches the paper, soft and faint where
 * the wrist is above it.
 */
export const handFragment = /* glsl */ `
${picture}
uniform float uShow;
varying vec2 vAt;
float limb(vec2 p, vec2 a, vec2 b, float ra, float rb) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h) - mix(ra, rb, h);
}
float join(float a, float b, float k) {
  float h = max(k - abs(a - b), 0.0) / k;
  return min(a, b) - h * h * k * 0.25;
}
void main() {
  vec2 p = mat2(${HAND_TURN[0]}, ${HAND_TURN[1]}, -${HAND_TURN[1]}, ${HAND_TURN[0]}) * vAt / ${HAND_SIZE};
  float index = join(${HAND.index.map(limb).join(", ")}, 0.3);
  float middle = ${limb(HAND.middle)};
  float ringFinger = ${limb(HAND.ring)};
  float little = ${limb(HAND.little)};
  float thumb = join(${HAND.thumb.map(limb).join(", ")}, 0.5);
  float palm = ${limb(HAND.palm)};
  float arm = ${limb(HAND.arm)};
  float d = join(join(index, palm, 0.8), arm, 1.8);
  d = join(d, join(min(middle, little), ringFinger, 0.12), 0.3);
  d = join(d, thumb, 0.8);
  float high = smoothstep(0.0, 15.0, p.y);
  float soft = mix(0.16, 0.95, high);
  float shade = (1.0 - smoothstep(-soft, soft, d)) * mix(0.5, 0.26, high);
  gl_FragColor = vec4(vec3(0.010, 0.013, 0.030) * shade, shade) * uShow * inPicture(gl_FragCoord.xy);
}
`;

/** The class (Teach): when the teacher's wave reaches a plate it lights up and its curve rises by 3. */
const teachArrive = /* glsl */ `
uniform float uProgress;
uniform float uTeachBorn;
uniform float uTeachSpeed;
uniform vec2 uGridCenter;
float arrival(vec2 c) {
  return uTeachBorn + distance(c, uGridCenter) / (100.0 * uTeachSpeed);
}
`;

export const cardVertex = /* glsl */ `
${teachArrive}
varying vec2 vUv;
varying float vLit;
void main() {
  vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.0);
  vec2 c = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz;
  float a = arrival(c);
  vLit = smoothstep(a - 0.008, a + 0.012, uProgress);
  vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

/** The room round each class sheet for its shadow, in world units. */
export const SHEET_EDGE = 0.5;

/**
 * A sheet of paper for each student: night until the teacher's wave lights it, then the same bright
 * paper as the printed plate, with a soft shadow toward the lower right of the screen.
 */
export const cardFragment = /* glsl */ `
${picture}
uniform vec2 uCard;
uniform float uInk;
uniform float uShow;
uniform vec3 uPaper;
varying vec2 vUv;
varying float vLit;
float box(vec2 p, vec2 half_) {
  vec2 q = abs(p) - half_;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
}
void main() {
  vec2 p = (vUv - 0.5) * (uCard + 2.0 * ${SHEET_EDGE.toFixed(2)});
  float d = box(p, uCard * 0.5);
  float px = fwidth(d);
  float sheet = 1.0 - smoothstep(-px, px, d);
  float lit = max(vLit, uInk);
  vec3 c = mix(uPaper * 0.12, uPaper * 1.7, lit) * mix(1.0, 0.93, smoothstep(-0.12, 0.0, d));
  // Screen right is world -x and screen down is toward the camera (the sheet's own +y).
  float shade = 0.2 * lit * (1.0 - smoothstep(-0.05, 0.4, box(p - vec2(-0.07, 0.11), uCard * 0.5))) * (1.0 - sheet);
  vec4 paint = vec4(c * sheet + vec3(0.007, 0.01, 0.032) * shade, sheet + shade);
  // A sheet under the words would sit behind them: it leaves the words' side of the screen.
  gl_FragColor = paint * uShow * inPicture(gl_FragCoord.xy);
}
`;

/** Each class plate's own graph, in that plate's page coordinates (page right is world -x). */
const cardCurve = /* glsl */ `
${classFunctionGlsl}
uniform vec2 uCard;
uniform float uPaperY;
vec3 onCard(vec2 center, float x, float y) {
  return vec3(center.x - x / 3.0 * 0.42 * uCard.x, uPaperY + 0.015, center.y + (y - 0.5) / 11.0 * 0.85 * uCard.y);
}
`;

export const cardLineVertex = /* glsl */ `
${teachArrive}
${cardCurve}
${picture}
uniform vec2 uView;
uniform float uInk;
uniform float uShow;
uniform float uPixelRatio;
uniform float uPxPerUnit;
attribute vec2 aCenter;
attribute float aFn;
attribute float aX;
varying vec4 vPaint;
varying float vBlur;
void main() {
  float a = arrival(aCenter);
  float lit = max(smoothstep(a - 0.008, a + 0.012, uProgress), uInk);
  float y = classFn(aFn, aX) + 3.0 * smoothstep(a, a + 0.02, uProgress);
  vec4 mv = modelViewMatrix * vec4(onCard(aCenter, aX, y), 1.0);
  gl_Position = projectionMatrix * mv;
  // A dim glow on a plate still in the dark; cobalt ink once the plate is lit, as on any paper.
  float show = uShow * step(y, 6.0) * inPicture((gl_Position.xy / gl_Position.w * 0.5 + 0.5) * uView);
  vPaint = mix(vec4(vec3(0.30, 0.42, 1.0) * 0.35, 0.0), vec4(0.022, 0.045, 0.47, 1.0), lit) * show;
  vBlur = 0.35;
  gl_PointSize = show < 0.01 ? 0.0 : clamp(0.055 * uPxPerUnit / -mv.z, 1.6, 4.0) * uPixelRatio;
}
`;

/**
 * Each student's point. As the teacher's wave reaches a plate, a point splits off the teacher's point
 * and flies to it; it searches its own graph for the lowest point, closes a ring when found, then
 * flies back and merges into the teacher's point. On its plate it is a printed mark; in the air
 * between plates, a lamp.
 */
export const studentVertex = /* glsl */ `
${teachArrive}
${cardCurve}
${locator}
${picture}
uniform vec2 uView;
uniform float uPixelRatio;
uniform float uScale;
uniform vec3 uMain;
uniform float uPxPerUnit;
uniform float uClassShow;
uniform float uInk;
attribute vec2 aCenter;
attribute float aFn;
attribute float aStartX;
attribute float aTargetX;
attribute float aFindAt;
varying float vFound;
varying float vShow;
varying float vGround;
varying float vDisc;
varying float vSize;
float ease(float t) { return t * t * (3.0 - 2.0 * t); }
void main() {
  float a = arrival(aCenter);
  float found = aFindAt + ${SEARCH.toFixed(3)};
  float t = ease(smoothstep(aFindAt, found, uProgress));
  float x = mix(aStartX, aTargetX, t);
  float y = classFn(aFn, x) + 3.0 * smoothstep(a, a + 0.02, uProgress);
  float split = ease(smoothstep(a - 0.012, a + 0.008, uProgress));
  // They fly back one by one, nearest first: the wave reached the near plates first, too.
  float back = ${HOMING.start.toFixed(4)} + (a - uTeachBorn) * ${HOMING.after.toFixed(4)};
  float merge = ease(smoothstep(back, back + ${HOMING.flight.toFixed(4)}, uProgress));
  vec3 p = mix(mix(uMain, onCard(aCenter, x, y), split), uMain, merge);
  vec4 mv = viewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  vFound = smoothstep(found - 0.002, found + 0.002, uProgress) * (1.0 - smoothstep(found + 0.008, found + 0.028, uProgress));
  // Once home it is part of the teacher's point; on its way it never flies over the words.
  vShow = smoothstep(0.0, 0.15, split) * (1.0 - smoothstep(0.9, 1.0, merge)) * inPicture((gl_Position.xy / gl_Position.w * 0.5 + 0.5) * uView);
  // On paper once it has landed, for as long as its plate is there; in light mode, always.
  vGround = max(uInk, smoothstep(0.75, 1.0, split) * (1.0 - smoothstep(0.0, 0.25, merge)) * uClassShow);
  // Never larger than its plate can carry: on a small screen the whole class is small.
  float plate = uCard.x * uPxPerUnit / -mv.z;
  vDisc = min(discRadius(-mv.z, uScale * 0.7), max(2.6, plate * 0.045));
  vSize = vDisc * ${(LOCATOR.reach * 2).toFixed(1)};
  gl_PointSize = vShow < 0.01 ? 0.0 : vSize * uPixelRatio;
}
`;

export const studentFragment = /* glsl */ `
${locator}
uniform float uPixelRatio;
varying float vFound;
varying float vShow;
varying float vGround;
varying float vDisc;
varying float vSize;
void main() {
  gl_FragColor = locator((gl_PointCoord - 0.5) * vSize, vDisc, vGround, vFound, 1.0 / uPixelRatio) * vShow;
}
`;
