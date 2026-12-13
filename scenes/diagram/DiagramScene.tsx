"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Line, PerspectiveCamera } from "@react-three/drei";
import { MathUtils, type Group, type Mesh, type PerspectiveCamera as PerspectiveCameraImpl } from "three";
import type { ToneFrame } from "@unseen/engine";
import type { TactileDoc } from "@unseen/tactile-schema";
import { buildPlate, pointOnPlate, type Plate } from "../world/plate";
import { ReliefPlate } from "../world/TouchLightPlate";
import StudioRig from "../studio/StudioRig";

export type Mark = { at: readonly [number, number]; label: string; color?: string };

const ABOVE = 0.42; // just above the tallest raised feature (2 mm base plus 1.6 mm landmarks)

/** Looks down at the plate and steps back for tall, narrow boxes so the whole plate stays in view. */
function PlateCamera() {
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

/**
 * The sound made visible (ADR-044): a ring around the cursor that widens with loudness, and a
 * column whose height is the pitch. Pan is where the cursor is, left to right. Hidden when silent.
 */
function ToneRing({ plate, doc, cursor, tone, still }: { plate: Plate; doc: TactileDoc; cursor: [number, number] | null; tone: React.RefObject<ToneFrame | null>; still: boolean }) {
  const group = useRef<Group>(null);
  const ring = useRef<Mesh>(null);
  const column = useRef<Mesh>(null);
  const target = cursor ? pointOnPlate(plate, doc, cursor) : null;
  const tx = target?.[0] ?? 0;
  const tz = target?.[1] ?? 0;
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => invalidate(), [tx, tz, invalidate]);
  useFrame((_, delta) => {
    const g = group.current;
    const t = tone.current;
    if (!g || !ring.current || !column.current) return;
    const on = !!target && !!t?.active;
    g.visible = on;
    if (!on || !t) return;
    g.position.x = still ? tx : MathUtils.damp(g.position.x, tx, 14, delta);
    g.position.z = still ? tz : MathUtils.damp(g.position.z, tz, 14, delta);
    const loud = Math.max(0, Math.min(1, t.gain));
    const pitch = Math.max(0, Math.min(1, Math.log2(Math.max(55, t.hz) / 110) / 4)); // 110 Hz to 1760 Hz
    ring.current.scale.setScalar(0.6 + loud * 0.8);
    column.current.scale.y = 0.05 + pitch * 2.4;
    column.current.position.y = ABOVE + column.current.scale.y / 2;
    if (!still) invalidate();
  });
  return (
    <group ref={group} visible={false}>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, ABOVE, 0]}>
        <torusGeometry args={[0.55, 0.035, 8, 48]} />
        <meshBasicMaterial color="#8ab4ff" transparent opacity={0.95} toneMapped={false} />
      </mesh>
      <mesh ref={column}>
        <cylinderGeometry args={[0.05, 0.05, 1, 10]} />
        <meshBasicMaterial color="#cfe0ff" transparent opacity={0.9} toneMapped={false} />
      </mesh>
    </group>
  );
}

/**
 * A Tactile document as its printable relief plate (ADR-044), lit where the sound cursor is,
 * with the tone shown as a ring and a column, and, after a challenge, the searched path and the
 * marks. Decorative: every fact here is spoken and written on the page.
 */
export default function DiagramScene({
  doc,
  params,
  cursor,
  tone,
  trail,
  marks,
  still,
}: {
  doc: TactileDoc;
  params?: Record<string, number>;
  cursor: [number, number] | null;
  tone?: React.RefObject<ToneFrame | null>;
  trail?: readonly (readonly [number, number])[];
  marks?: readonly Mark[];
  still: boolean;
}) {
  const plate = useMemo(() => buildPlate(doc, params), [doc, params]);
  useEffect(() => () => plate.geometry.dispose(), [plate]);
  const level = useRef(0);
  const silent = useRef<ToneFrame | null>(null);
  const toneRef = tone ?? silent;
  useFrame(() => {
    const t = toneRef.current;
    level.current = t?.active ? t.gain : 0;
  });

  const path = useMemo(() => (trail && trail.length > 1 ? trail.map((p) => { const [x, z] = pointOnPlate(plate, doc, [p[0], p[1]]); return [x, ABOVE, z] as [number, number, number]; }) : null), [trail, plate, doc]);
  const pins = useMemo(() => (marks ?? []).map((m) => ({ ...m, xz: pointOnPlate(plate, doc, [m.at[0], m.at[1]]) })), [marks, plate, doc]);

  return (
    <>
      {/* The reference pages keep their own background; the stage lighting is the same. */}
      <StudioRig background="#0b0d12" />
      <PlateCamera />
      <ReliefPlate plate={plate} doc={doc} cursor={cursor} level={level} reducedMotion={still} />
      <ToneRing plate={plate} doc={doc} cursor={cursor} tone={toneRef} still={still} />
      {path && <Line points={path} color="#ff7eb6" lineWidth={3} dashed dashSize={0.25} gapSize={0.15} />}
      {pins.map((m) => (
        <group key={m.label} position={[m.xz[0], 0, m.xz[1]]}>
          <mesh position={[0, ABOVE + 0.5, 0]}>
            <cylinderGeometry args={[0.05, 0.05, 1, 10]} />
            <meshBasicMaterial color={m.color ?? "#ffffff"} toneMapped={false} />
          </mesh>
          <mesh position={[0, ABOVE + 1.05, 0]}>
            <sphereGeometry args={[0.16, 16, 12]} />
            <meshBasicMaterial color={m.color ?? "#ffffff"} toneMapped={false} />
          </mesh>
        </group>
      ))}
    </>
  );
}
