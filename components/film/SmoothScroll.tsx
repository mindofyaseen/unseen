"use client";

import { useEffect } from "react";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { useReducedMotion } from "@/components/ui/motion";

/**
 * Smooths wheel scrolling on the Home film only, so notched mouse wheels glide instead of stepping.
 * The page keeps its native scroll position: keyboard, screen readers, touch and anchor links work
 * as before. With motion off there is no smoothing.
 */
export function SmoothScroll() {
  const still = useReducedMotion();
  useEffect(() => {
    if (still) return;
    const lenis = new Lenis({
      autoRaf: true,
      anchors: true,
      // A short glide: smooth notched wheels without the page drifting on after you stop.
      lerp: 0.2,
      smoothWheel: true,
      stopInertiaOnNavigate: true,
      prevent: (node: HTMLElement) => node.closest?.(".menu-sheet") !== null,
    });
    return () => lenis.destroy();
  }, [still]);
  return null;
}
