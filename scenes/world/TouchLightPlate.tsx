"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { PerspectiveCamera } from "@react-three/drei";
import { Color, MathUtils, Vector2, type MeshPhysicalMaterial, type WebGLProgramParametersWithUniforms } from "three";
import type { TactileDoc } from "@unseen/tactile-schema";
import { injectTouchLight, type TouchUniforms } from "@/shaders/touchLight";
import { CERAMIC } from "../studio/materials";
import StudioRig, { AMBER } from "../studio/StudioRig";
import { buildPlate, pointOnPlate, type Plate } from "./plate";

const BASE = 0.2; // the plate's base is 2 mm thick

/**
 * The relief plate a student would print, lit by the touch light (ADR-042). `cursor` is the
 * engine's sound cursor in the document's own units; `level` holds the tone's loudness (0 to 1)
 * and is read every frame without re-rendering React.
 */
export function ReliefPlate({
  plate: given,
  doc,
  cursor,
  cursorRef,
  level,
  reducedMotion,
}: {
  /** A plate built by the caller (with live parameters); built here from `doc` when missing. */
  plate?: Plate;
  doc: TactileDoc;
  /** The sound cursor in document units, or null when idle. */
  cursor: [number, number] | null;
  /** Optional: a cursor that changes every frame (read in the frame loop, never through React). */
  cursorRef?: React.RefObject<[number, number] | null>;
  level: React.RefObject<number>;
  reducedMotion: boolean;
}) {
  const own = useMemo(() => (given ? null : buildPlate(doc)), [given, doc]);
  useEffect(() => () => own?.geometry.dispose(), [own]);
  const plate = (given ?? own)!;

  const target = cursor ? pointOnPlate(plate, doc, cursor) : null;
  const targetX = target?.[0];
  const targetZ = target?.[1];

  // The plate is a physically based ceramic; the touch light is injected into its shader
  // (ADR-046), so the studio's rim lights and the warm pool share one surface.
  const material = useRef<MeshPhysicalMaterial>(null);
  const touchUniforms = useRef<TouchUniforms | null>(null);
  const onBeforeCompile = useMemo(
    () => (shader: WebGLProgramParametersWithUniforms) => {
      const u: TouchUniforms = {
        uTouch: { value: new Vector2(0, 0) },
        uStrength: { value: 0 },
        uLevel: { value: 0 },
        uTime: { value: 0 },
        uBase: { value: BASE },
        uWarm: { value: new Color(AMBER) },
      };
      injectTouchLight(shader, u);
      touchUniforms.current = u;
    },
    [],
  );

  // With reduced motion the canvas draws on demand: ask for a frame whenever the cursor moves.
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => invalidate(), [targetX, targetZ, invalidate]);

  useFrame((state, delta) => {
    const u = touchUniforms.current;
    if (!u) return;
    const live = cursorRef?.current;
    const [tx, tz] = live ? pointOnPlate(plate, doc, live) : [targetX ?? 0, targetZ ?? 0];
    const on = live || targetX !== undefined ? 1 : 0;
    const touch = u.uTouch.value;
    const lvl = level.current ?? 0;
    if (reducedMotion) {
      touch.set(tx, tz);
      u.uStrength.value = on;
      u.uLevel.value = lvl;
      return;
    }
    touch.x = MathUtils.damp(touch.x, tx, 12, delta);
    touch.y = MathUtils.damp(touch.y, tz, 12, delta);
    u.uStrength.value = MathUtils.damp(u.uStrength.value, on, 6, delta);
    u.uLevel.value = MathUtils.damp(u.uLevel.value, lvl, 10, delta);
    u.uTime.value += delta;
    state.invalidate();
  });

  return (
    <mesh geometry={plate.geometry}>
      <meshPhysicalMaterial ref={material} {...CERAMIC} onBeforeCompile={onBeforeCompile} />
    </mesh>
  );
}

/** The plate on its own, seen from above (the /world page). */
export default function TouchLightPlate(props: Parameters<typeof ReliefPlate>[0]) {
  return (
    <>
      <StudioRig />
      <PerspectiveCamera makeDefault position={[0, 13, 10.5]} fov={38} onUpdate={(c) => c.lookAt(0, 0, 0.4)} />
      <ReliefPlate {...props} />
    </>
  );
}
