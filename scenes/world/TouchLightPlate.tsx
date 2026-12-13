"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { PerspectiveCamera } from "@react-three/drei";
import { Color, MathUtils, Vector2, type ShaderMaterial } from "three";
import type { TactileDoc } from "@unseen/tactile-schema";
import { touchLightFragment, touchLightVertex } from "@/shaders/touchLight";
import { buildPlate, pointOnPlate } from "./plate";

const BASE = 0.2; // the plate's base is 2 mm thick

/**
 * The relief plate a student would print, lit by the touch light (ADR-042). `cursor` is the
 * engine's sound cursor in the document's own units; `level` holds the tone's loudness (0 to 1)
 * and is read every frame without re-rendering React.
 */
export default function TouchLightPlate({
  doc,
  cursor,
  level,
  reducedMotion,
}: {
  doc: TactileDoc;
  cursor: [number, number] | null;
  level: React.RefObject<number>;
  reducedMotion: boolean;
}) {
  const plate = useMemo(() => buildPlate(doc), [doc]);
  useEffect(() => () => plate.geometry.dispose(), [plate]);

  const target = cursor ? pointOnPlate(plate, doc, cursor) : null;
  const tx = target?.[0] ?? 0;
  const tz = target?.[1] ?? 0;
  const on = target ? 1 : 0;

  const material = useRef<ShaderMaterial>(null);
  const uniforms = useMemo(
    () => ({
      uTouch: { value: new Vector2(0, 0) },
      uStrength: { value: 0 },
      uLevel: { value: 0 },
      uTime: { value: 0 },
      uBase: { value: BASE },
      uPaper: { value: new Color("#e9e4d8") },
      uWarm: { value: new Color("#ffb347") },
    }),
    [],
  );

  // With reduced motion the canvas draws on demand: ask for a frame whenever the cursor moves.
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => invalidate(), [tx, tz, on, invalidate]);

  useFrame((state, delta) => {
    const u = material.current?.uniforms;
    if (!u) return;
    const touch = u.uTouch!.value as Vector2;
    const lvl = level.current ?? 0;
    if (reducedMotion) {
      touch.set(tx, tz);
      u.uStrength!.value = on;
      u.uLevel!.value = lvl;
      return;
    }
    touch.x = MathUtils.damp(touch.x, tx, 12, delta);
    touch.y = MathUtils.damp(touch.y, tz, 12, delta);
    u.uStrength!.value = MathUtils.damp(u.uStrength!.value as number, on, 6, delta);
    u.uLevel!.value = MathUtils.damp(u.uLevel!.value as number, lvl, 10, delta);
    u.uTime!.value = (u.uTime!.value as number) + delta;
    state.invalidate();
  });

  return (
    <>
      <PerspectiveCamera makeDefault position={[0, 13, 10.5]} fov={38} onUpdate={(c) => c.lookAt(0, 0, 0.4)} />
      <mesh geometry={plate.geometry}>
        <shaderMaterial ref={material} uniforms={uniforms} vertexShader={touchLightVertex} fragmentShader={touchLightFragment} />
      </mesh>
    </>
  );
}
