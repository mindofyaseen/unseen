"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { View } from "@react-three/drei";
import { useStage } from "./Stage";

// Post-processing loads only on tier 2 (ADR-048), so phones never download it.
const ViewEffects = dynamic(() => import("./ViewEffects"), { ssr: false });

/** The drei View, in its own chunk so Three.js never loads before the first paint. */
export default function StageViewPort({ children, box }: { children: React.ReactNode; box: React.RefObject<HTMLElement | null> }) {
  const { tier } = useStage();
  // Once the composer draws the view, the View stops drawing it, so the scene renders once.
  const [fx, setFx] = useState(false);
  return (
    <View className="stage-view-port" visible={!fx}>
      {children}
      {tier === 2 ? <ViewEffects box={box} onReady={setFx} /> : null}
    </View>
  );
}
