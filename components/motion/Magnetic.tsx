"use client";

import { useEffect } from "react";

/** How far (in pixels) an element follows the pointer at most. */
const PULL = 8;

/**
 * Magnetic hover (ADR-050): any element marked `data-magnetic` leans a few pixels toward the
 * pointer while it is over it, and springs back when it leaves. Only on devices with a real
 * hover pointer and only without reduced motion; purely visual, the element never moves for
 * keyboard focus or touch, and its hit area stays where it was.
 */
export default function Magnetic() {
  useEffect(() => {
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let current: HTMLElement | null = null;
    const release = () => {
      if (current) current.style.transform = "";
      current = null;
    };
    const move = (e: PointerEvent) => {
      if (!fine.matches || still.matches) return release();
      const el = (e.target as Element | null)?.closest?.<HTMLElement>("[data-magnetic]") ?? null;
      if (el !== current) release();
      if (!el) return;
      current = el;
      const r = el.getBoundingClientRect();
      const dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
      const dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
      el.style.transform = `translate(${(dx * PULL).toFixed(2)}px, ${(dy * PULL * 0.6).toFixed(2)}px)`;
    };
    document.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerleave", release);
    return () => {
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerleave", release);
      release();
    };
  }, []);
  return null;
}
