"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Color, MathUtils, Vector2, type MeshPhysicalMaterial, type WebGLProgramParametersWithUniforms } from "three";
import type { ToneFrame } from "@unseen/engine";
import type { TactileDoc } from "@unseen/tactile-schema";
import { pitchFromY, pitchOf, slopeOf } from "./acoustics";
import { injectTouchLight, type TouchUniforms } from "@/shaders/touchLight";
import { CERAMIC } from "../studio/materials";
import StudioRig, { AMBER, CYAN } from "../studio/StudioRig";
import PlateCamera from "./PlateCamera";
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
  tone,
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
  /** Optional: the explorer's tone, for the pitch the ripples follow (else the cursor's height). */
  tone?: React.RefObject<ToneFrame | null>;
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
        uTouchPrev: { value: new Vector2(0, 0) },
        uStrength: { value: 0 },
        uLevel: { value: 0 },
        uPitch: { value: 0.5 },
        uSlope: { value: 0 },
        uTime: { value: 0 },
        uBase: { value: BASE },
        uWarm: { value: new Color(AMBER) },
        uCool: { value: new Color(CYAN) },
      };
      injectTouchLight(shader, u);
      touchUniforms.current = u;
    },
    [],
  );

  // With reduced motion the canvas draws on demand: ask for a frame whenever the cursor moves.
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => invalidate(), [targetX, targetZ, invalidate]);

  // The last cursor (document units) and slope, for the acoustic shader.
  const acoustic = useRef<{ last: [number, number] | null; slope: number }>({ last: null, slope: 0 });

  useFrame((state, delta) => {
    const u = touchUniforms.current;
    if (!u) return;
    const live = cursorRef?.current;
    const at = live ?? cursor;
    const [tx, tz] = live ? pointOnPlate(plate, doc, live) : [targetX ?? 0, targetZ ?? 0];
    const on = live || targetX !== undefined ? 1 : 0;
    const touch = u.uTouch.value;
    const prev = u.uTouchPrev.value;
    const lvl = level.current ?? 0;
    const a = acoustic.current;
    if (at) {
      if (a.last) a.slope = slopeOf(a.last, at, doc.space) ?? a.slope;
      a.last = [at[0], at[1]];
    }
    const t = tone?.current;
    const pitch = t?.active ? pitchOf(t.hz) : at ? pitchFromY(at[1], doc.space) : 0.5;
    if (reducedMotion) {
      touch.set(tx, tz);
      prev.set(tx, tz);
      u.uStrength.value = on;
      u.uLevel.value = lvl;
      u.uPitch.value = pitch;
      u.uSlope.value = a.slope;
      return;
    }
    touch.x = MathUtils.damp(touch.x, tx, 12, delta);
    touch.y = MathUtils.damp(touch.y, tz, 12, delta);
    // The second wave source trails the cursor, so moving makes the waves interfere.
    prev.x = MathUtils.damp(prev.x, touch.x, 2.5, delta);
    prev.y = MathUtils.damp(prev.y, touch.y, 2.5, delta);
    u.uStrength.value = MathUtils.damp(u.uStrength.value, on, 6, delta);
    u.uLevel.value = MathUtils.damp(u.uLevel.value, lvl, 10, delta);
    u.uPitch.value = MathUtils.damp(u.uPitch.value, pitch, 8, delta);
    u.uSlope.value = MathUtils.damp(u.uSlope.value, a.slope, 6, delta);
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
      <PlateCamera />
      <ReliefPlate {...props} />
    </>
  );
}
