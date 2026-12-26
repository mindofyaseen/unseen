import type { Camera, Scene, WebGLRenderer, WebGLRenderTarget } from "three";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

/** The most the film's grain may change a pixel, as a part of full white (Motion Guide, "Paper": 1.5%). */
export const FILM_GRAIN = 0.014;

/** One step of an 8-bit screen, spread evenly (interleaved gradient noise): it hides bands on cheap panels. */
const dither = /* glsl */ `
      float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      gl_FragColor.rgb += (n - 0.5) / 255.0;`;

/**
 * The film's grain (PLAN 5b, "The grain"): two sizes of still noise, one and two pixels wide, strongest in
 * the middle tones and a quarter of that in black and white. It belongs to the screen and never moves.
 */
const filmGrain = (most: number) => /* glsl */ `
      vec2 at = gl_FragCoord.xy;
      float grain = speck(at) + speck(floor(at * 0.5) + 311.7) - 1.0;
      float tone = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
      gl_FragColor.rgb += grain * ${most.toFixed(4)} * (0.25 + 3.0 * tone * (1.0 - tone));`;
const speck = /* glsl */ `
float speck(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
`;

/**
 * The last step of every picture, in one pass over the screen instead of three: tone mapping, the
 * screen's colour space, a dither and the grain if the picture has one, then the overlay on top. The
 * overlay is the orange point: it is drawn after the tone mapping, so its colours stay exactly the design
 * system's.
 */
export class FinishPass extends OutputPass {
  constructor(
    private readonly overlay: Scene,
    private readonly camera: Camera,
    grain = 0,
  ) {
    super();
    const { fragmentShader } = this.material;
    this.material.fragmentShader = fragmentShader
      .replace("void main()", `${speck}void main()`)
      .replace(/}\s*$/, `${dither}${grain ? filmGrain(grain) : ""}\n}`);
  }

  override render(
    renderer: WebGLRenderer,
    writeBuffer: WebGLRenderTarget,
    readBuffer: WebGLRenderTarget,
    deltaTime: number,
    maskActive: boolean,
  ): void {
    super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
    const clears = renderer.autoClear;
    renderer.autoClear = false;
    renderer.render(this.overlay, this.camera);
    renderer.autoClear = clears;
  }
}
