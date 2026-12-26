"use client";

import { useEffect, useRef } from "react";
import { useReducedMotion } from "@/components/ui/motion";
import { lights, worldOf } from "./lights";
import { stage } from "./store";

/**
 * The one canvas behind every page, mounted once in the site layout and never remounted.
 * Decorative: every fact and control it shows also exists in the HTML.
 * `data-stage` on <html>: "live" once the stage is built and can draw, "still" for the version
 * without it (no WebGL, or no motion wanted).
 * `data-canvas` on <html>: what the canvas draws now ("film" or "lab"); absent while it sleeps.
 * `data-motion="off"`, `data-lights="on"` and `data-world` on <html>: the learner's choices, for
 * `globals.css`. The first script sets them before the first paint, and this keeps them true from then on.
 */
export function StageCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);
  const still = useReducedMotion();

  // Before any page's own effects, so a page never draws in the wrong light first.
  useEffect(() => {
    const apply = () => {
      const lightsOn = lights.load();
      stage.set({ lightsOn });
      const html = document.documentElement;
      if (lightsOn) html.dataset.lights = "on";
      else delete html.dataset.lights;
      // The film has light of its own in its pictures (FilmProgress); every other page is as chosen.
      if (stage.get().film === null) html.dataset.world = worldOf(lightsOn);
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute("content", lightsOn ? "#fcf8ef" : "#07080c");
    };
    apply();
    return lights.subscribe(apply);
  }, []);
  useEffect(() => {
    const html = document.documentElement;
    if (still) {
      html.dataset.motion = "off";
      html.dataset.stage = "still";
      return () => void delete html.dataset.motion;
    }
    let disposed = false;
    let dispose: (() => void) | undefined;
    const build = async () => {
      const { Stage, detectTier } = await import("@/scenes/stage/Stage");
      const canvas = ref.current;
      if (disposed || !canvas) return;
      const tier = detectTier();
      if (tier === 0) {
        html.dataset.stage = "still";
        return;
      }
      const stage = new Stage(
        canvas,
        tier,
        () => (html.dataset.stage = "live"),
        () => {
          html.dataset.stage = "still";
          delete html.dataset.canvas;
        },
        (scene) => {
          if (scene) html.dataset.canvas = scene;
          else delete html.dataset.canvas;
        },
      );
      dispose = () => {
        stage.dispose();
        delete html.dataset.canvas;
      };
    };
    // Its file may not arrive on a bad connection: then the still figures stand in.
    build().catch((e: unknown) => {
      console.warn("The stage could not be built", e);
      if (!disposed) html.dataset.stage = "still";
    });
    return () => {
      disposed = true;
      dispose?.();
    };
  }, [still]);

  return (
    <canvas
      ref={ref}
      className="stage-canvas"
      aria-hidden="true"
      tabIndex={-1}
    />
  );
}
