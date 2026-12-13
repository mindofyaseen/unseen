"use client";

import { useEffect } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { useReducedMotion } from "../stage/useReducedMotion";

/**
 * Smooth scrolling and one animation clock (ADR-042). Lenis is driven by the GSAP ticker, so
 * scroll and every GSAP animation share one frame loop, and ScrollTrigger updates on each
 * Lenis scroll. When the visitor prefers reduced motion there is no Lenis at all (native
 * scrolling) and GSAP animations finish instantly. Keyboard scrolling and anchor jumps stay
 * native, so focus always moves with the reader.
 */
export default function MotionProvider({ children }: { children: React.ReactNode }) {
  const reduced = useReducedMotion();

  useEffect(() => {
    gsap.registerPlugin(ScrollTrigger);
    gsap.defaults({ duration: reduced ? 0 : 0.8, ease: "power2.out" });
    if (reduced) return;
    const lenis = new Lenis({ autoRaf: false, lerp: 0.12, anchors: false });
    const onScroll = () => ScrollTrigger.update();
    lenis.on("scroll", onScroll);
    const tick = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
    };
  }, [reduced]);

  return <>{children}</>;
}
