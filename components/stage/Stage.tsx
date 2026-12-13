"use client";

import dynamic from "next/dynamic";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { chooseTier, readDeviceSignals, type Tier } from "./quality";
import { useReducedMotion } from "./useReducedMotion";
import "@/styles/stage.css";

const StageCanvas = dynamic(() => import("./StageCanvas"), { ssr: false });

interface StageState {
  /** Null until the device has been measured (the box stays empty until then). */
  tier: Tier | null;
  reducedMotion: boolean;
  /** Drop to the still fallback, for example when the GPU loses the WebGL context. */
  demote: () => void;
  /** Called by a StageView when it comes near the screen: only then does Three.js load. */
  want: () => void;
  /** True once the shared canvas is mounted; until then StageViews show their still fallback. */
  live: boolean;
}

const StageContext = createContext<StageState>({ tier: null, reducedMotion: true, demote: () => {}, want: () => {}, live: false });

export function useStage(): StageState {
  return useContext(StageContext);
}

/**
 * One WebGL canvas for the whole site (ADR-042). It sits fixed behind the page, is hidden from
 * assistive technology and never takes focus. Each 3D picture on a page is a `StageView`: a
 * normal DOM box that the canvas draws into, so the page keeps its own reading order.
 * Three.js loads only after the first paint, and only once a 3D box comes near the screen.
 */
export default function StageProvider({ children, className }: { children: React.ReactNode; className?: string }) {
  const reducedMotion = useReducedMotion();
  const [tier, setTier] = useState<Tier | null>(null);
  const [wanted, setWanted] = useState(false);
  // Phones and small machines (tier 1) wait for the first scroll, tap or key press before loading
  // Three.js, so the page is usable at once; the still picture shows until then.
  const [engaged, setEngaged] = useState(false);
  useEffect(() => {
    if (engaged) return;
    const on = () => setEngaged(true);
    const events = ["pointerdown", "keydown", "wheel", "touchstart", "scroll"] as const;
    events.forEach((e) => window.addEventListener(e, on, { once: true, passive: true }));
    return () => events.forEach((e) => window.removeEventListener(e, on));
  }, [engaged]);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const measure = () => setTier(chooseTier(readDeviceSignals()));
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(measure, { timeout: 1500 });
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(measure, 200);
    return () => clearTimeout(id);
  }, []);

  const live = !!tier && wanted && (tier === 2 || engaged);
  const value = useMemo<StageState>(() => ({ tier, reducedMotion, demote: () => setTier(0), want: () => setWanted(true), live }), [tier, reducedMotion, live]);

  return (
    <StageContext.Provider value={value}>
      <div ref={root} className={className ? `stage-root ${className}` : "stage-root"}>
        {children}
        {live && tier ? <StageCanvas eventSource={root} tier={tier} reducedMotion={reducedMotion} onLost={value.demote} /> : null}
      </div>
    </StageContext.Provider>
  );
}
