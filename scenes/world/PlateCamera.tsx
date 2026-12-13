"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { PerspectiveCamera } from "@react-three/drei";
import type { PerspectiveCamera as PerspectiveCameraImpl } from "three";

/** Looks down at the plate and steps back for tall, narrow boxes so the whole plate stays in view. */
export default function PlateCamera() {
  const camera = useThree((s) => s.camera) as PerspectiveCameraImpl;
  const invalidate = useThree((s) => s.invalidate);
  useFrame(() => {
    const k = Math.min(2.2, Math.max(1, 1.5 / (camera.aspect || 1)));
    if (Math.abs(camera.position.y - 13 * k) > 1e-3) {
      camera.position.set(0, 13 * k, 10.5 * k);
      camera.lookAt(0, 0, 0.4);
      invalidate();
    }
  });
  return <PerspectiveCamera makeDefault position={[0, 13, 10.5]} fov={38} onUpdate={(c) => c.lookAt(0, 0, 0.4)} />;
}
