"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useStage } from "./Stage";

const StageViewPort = dynamic(() => import("./StageViewPort"), { ssr: false });

/**
 * A box on the page that the shared canvas draws a 3D scene into. Always decorative: the box is
 * hidden from assistive technology and every fact it shows is also in the page text. The still
 * `fallback` is in the server HTML, so the box is never empty: it stays on tier 0 (no WebGL,
 * Save Data, lost GPU) and until the 3D has loaded, which then takes its place.
 */
export default function StageView({ children, fallback, className }: { children: React.ReactNode; fallback: React.ReactNode; className?: string }) {
  const { want, live } = useStage();
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  // Load the 3D for this box only when it is within a screen of being seen.
  useEffect(() => {
    const el = box.current;
    if (!el || near) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setNear(true);
          want();
        }
      },
      { rootMargin: "50% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [near, want]);
  return (
    <div ref={box} className={className ? `stage-view ${className}` : "stage-view"} aria-hidden="true">
      {live && near ? <StageViewPort box={box}>{children}</StageViewPort> : <div className="stage-view-fallback">{fallback}</div>}
    </div>
  );
}
