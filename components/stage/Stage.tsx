"use client";

import dynamic from "next/dynamic";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { chooseTier, readDeviceSignals, type Tier } from "./quality";
import { useReducedMotion } from "./useReducedMotion";
import "@/styles/stage.css";

const StageCanvas = dynamic(() => import("./StageCanvas"), { ssr: false });

interface StageState {
  /** Null until the device has been measured (the still fallback shows until then). */
  tier: Tier | null;
  reducedMotion: boolean;
  /** Drop to the still fallback, for example when the GPU loses the WebGL context. */
  demote: () => void;
}

const StageContext = createContext<StageState>({ tier: null, reducedMotion: true, demote: () => {} });

export function useStage(): StageState {
  return useContext(StageContext);
}

/**
 * One WebGL canvas for the whole site (ADR-042). It sits fixed behind the page, is hidden from
 * assistive technology and never takes focus. Each 3D picture on a page is a `StageView`: a
 * normal DOM box that the canvas draws into, so the page keeps its own reading order.
 * Three.js loads only after the first paint, when the browser is idle.
 */
export default function StageProvider({ children }: { children: React.ReactNode }) {
  const reducedMotion = useReducedMotion();
  const [tier, setTier] = useState<Tier | null>(null);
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

  const value = useMemo<StageState>(() => ({ tier, reducedMotion, demote: () => setTier(0) }), [tier, reducedMotion]);

  return (
    <StageContext.Provider value={value}>
      <div ref={root} className="stage-root">
        {children}
        {tier ? <StageCanvas eventSource={root} tier={tier} reducedMotion={reducedMotion} onLost={value.demote} /> : null}
      </div>
    </StageContext.Provider>
  );
}
