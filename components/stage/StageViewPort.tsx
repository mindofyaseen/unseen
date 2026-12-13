"use client";

import { View } from "@react-three/drei";

/** The drei View, in its own chunk so Three.js never loads before the first paint. */
export default function StageViewPort({ children }: { children: React.ReactNode }) {
  return <View className="stage-view-port">{children}</View>;
}
