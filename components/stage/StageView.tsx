"use client";

import { View } from "@react-three/drei";
import { useStage } from "./Stage";

/**
 * A box on the page that the shared canvas draws a 3D scene into. Always decorative: the box is
 * hidden from assistive technology and every fact it shows is also in the page text. Until the
 * device is measured, and on tier 0, the still `fallback` shows instead.
 */
export default function StageView({ children, fallback, className }: { children: React.ReactNode; fallback: React.ReactNode; className?: string }) {
  const { tier } = useStage();
  return (
    <div className={className ? `stage-view ${className}` : "stage-view"} aria-hidden="true">
      {tier ? <View className="stage-view-port">{children}</View> : <div className="stage-view-fallback">{fallback}</div>}
    </div>
  );
}
