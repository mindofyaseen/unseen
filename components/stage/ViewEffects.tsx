"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { BlendFunction, BloomEffect, Effect, EffectComposer, EffectPass, NoiseEffect, RenderPass } from "postprocessing";
import { Color, HalfFloatType, Uniform, type PerspectiveCamera } from "three";

/**
 * The final grade. Applies the same ACES filmic curve the renderer uses (which only acts when
 * drawing straight to the screen, so a composer has to do it itself), but leaves the near-black
 * stage untouched, because ACES would crush it darker than the page. Then fades the edges toward
 * the scene's own background colour rather than to black, so the box melts into the page.
 */
class Grade extends Effect {
  constructor() {
    super(
      "Grade",
      /* glsl */ `
      uniform vec3 uColor;
      uniform float uStrength;
      vec3 rrtOdtFit(vec3 v) {
        vec3 a = v * (v + 0.0245786) - 0.000090537;
        vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
        return a / b;
      }
      vec3 acesFilmic(vec3 color) {
        const mat3 inM = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
        const mat3 outM = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
        color *= 1.0 / 0.6;
        return clamp(outM * rrtOdtFit(inM * color), 0.0, 1.0);
      }
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        float lum = dot(inputColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        vec3 c = mix(inputColor.rgb, acesFilmic(inputColor.rgb), smoothstep(0.004, 0.04, lum));
        vec2 d = (uv - 0.5) * vec2(1.0, 1.12);
        float v = smoothstep(0.28, 0.72, length(d));
        outputColor = vec4(mix(c, uColor, v * uStrength), inputColor.a);
      }`,
      { uniforms: new Map<string, Uniform>([["uColor", new Uniform(new Color("#06070a"))], ["uStrength", new Uniform(0.7)]]) },
    );
  }
}

/**
 * Post-processing for one stage view (ADR-048), tier 2 only, loaded in its own chunk.
 *
 * drei's View draws each scene into a scissored part of the shared canvas, which a normal
 * full-canvas composer would paint over. So each view gets its own composer: this component
 * renders the view's scene through it (the View itself stops drawing once this is ready), with
 * the viewport and scissor set to the view's box, so the final pass lands exactly there.
 *
 * Effects: selective bloom (only light brighter than the threshold glows, which is the emissive
 * beacons, acoustic rings and the touch light), ACES tone mapping that spares the near-black
 * stage, an edge fade toward the scene's background and fine film grain.
 */
export default function ViewEffects({ box, onReady }: { box: React.RefObject<HTMLElement | null>; onReady: (ready: boolean) => void }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const ready = useRef(false);

  const { c: composer, fade } = useMemo(() => {
    const fade = new Grade();
    const c = new EffectComposer(gl, { frameBufferType: HalfFloatType, multisampling: 4 });
    c.addPass(new RenderPass(scene, camera));
    const noise = new NoiseEffect({ blendFunction: BlendFunction.OVERLAY, premultiply: true });
    noise.blendMode.opacity.value = 0.05;
    c.addPass(
      new EffectPass(
        camera,
        new BloomEffect({ mipmapBlur: true, luminanceThreshold: 0.82, luminanceSmoothing: 0.18, intensity: 1.15, radius: 0.72 }),
        fade,
        noise,
      ),
    );
    return { c, fade };
  }, [gl, scene, camera]);

  useEffect(
    () => () => {
      composer.dispose();
      onReady(false);
    },
    [composer, onReady],
  );

  useFrame((state, delta) => {
    const el = box.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const c = state.gl.domElement.getBoundingClientRect();
    const w = r.width;
    const h = r.height;
    if (w < 1 || h < 1 || r.bottom < c.top || r.top > c.bottom) return;
    // The view's own camera (it may be swapped in after mount by a makeDefault camera).
    if (composer.passes[0] && (composer.passes[0] as RenderPass).mainCamera !== state.camera) composer.setMainCamera(state.camera);
    const cam = state.camera as PerspectiveCamera;
    if (cam.isPerspectiveCamera && Math.abs(cam.aspect - w / h) > 1e-4) {
      cam.aspect = w / h;
      cam.updateProjectionMatrix();
    }
    // The edge fade goes toward whatever background this scene sets.
    const bg = state.scene.background;
    if (bg instanceof Color) (fade.uniforms.get("uColor")!.value as Color).copy(bg);
    const left = r.left - c.left;
    const bottom = c.bottom - r.bottom;
    state.gl.setViewport(left, bottom, w, h);
    state.gl.setScissor(left, bottom, w, h);
    state.gl.setScissorTest(true);
    composer.render(delta);
    state.gl.setScissorTest(false);
    if (!ready.current) {
      ready.current = true;
      onReady(true);
    }
  }, 2);

  return null;
}
