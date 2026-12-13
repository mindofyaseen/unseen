"use client";

import { Canvas } from "@react-three/fiber";
import { View } from "@react-three/drei";
import { TIER_SETTINGS, type Tier } from "./quality";
import { usePageVisible } from "./useReducedMotion";

/**
 * The single canvas behind the site. Draws nothing while the tab is hidden, and only on demand
 * when the visitor prefers reduced motion (a frame is drawn when something changes, never a loop).
 */
export default function StageCanvas({
  eventSource,
  tier,
  reducedMotion,
  onLost,
}: {
  eventSource: React.RefObject<HTMLDivElement | null>;
  tier: Tier;
  reducedMotion: boolean;
  onLost: () => void;
}) {
  const visible = usePageVisible();
  const settings = TIER_SETTINGS[tier];
  return (
    <Canvas
      className="stage-canvas"
      aria-hidden="true"
      tabIndex={-1}
      eventSource={eventSource as React.RefObject<HTMLElement>}
      eventPrefix="client"
      dpr={settings.dpr}
      frameloop={!visible ? "never" : reducedMotion ? "demand" : "always"}
      gl={{ antialias: settings.antialias, alpha: true, powerPreference: tier === 2 ? "high-performance" : "low-power" }}
      onCreated={({ gl }) => {
        gl.domElement.addEventListener("webglcontextlost", (e) => {
          e.preventDefault();
          onLost();
        });
      }}
    >
      <View.Port />
    </Canvas>
  );
}
