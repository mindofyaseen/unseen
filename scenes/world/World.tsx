"use client";

import { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { PerspectiveCamera } from "@react-three/drei";
import gsap from "gsap";
import { Color, Vector2, type PerspectiveCamera as PerspectiveCameraImpl, type ShaderMaterial } from "three";
import { Explorer, presetById, presets } from "@unseen/engine";
import { dotFieldFragment, dotFieldVertex } from "@/shaders/dotField";
import { BrailleStation, CircuitStation, ClassroomStation, CurveStation, PAPER, WARM } from "./Stations3D";
import { cameraFor, STATIONS } from "./stations";
import { ReliefPlate } from "./TouchLightPlate";

const CURVE_DOC = presets().find((p) => p.category === "functions")!.doc;
const CIRCUIT_DOC = presetById("preset-series-circuit")?.doc ?? presets().find((p) => p.category === "circuits")!.doc;

/** Moves the camera to the active station: a smooth flight, or a cut when motion is reduced. */
function CameraRig({ active, still }: { active: number | null; still: boolean }) {
  const camera = useThree((s) => s.camera);
  const invalidate = useThree((s) => s.invalidate);
  const pose = useRef(cameraFor(null));
  const view = useRef({ px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: 0 });

  useEffect(() => {
    const next = cameraFor(active);
    pose.current = next;
    const to = { px: next.position[0], py: next.position[1], pz: next.position[2], tx: next.target[0], ty: next.target[1], tz: next.target[2] };
    const first = view.current.py === 0;
    if (still || first) {
      Object.assign(view.current, to);
      invalidate();
      return;
    }
    const tween = gsap.to(view.current, { ...to, duration: 1.6, ease: "power3.inOut", onUpdate: invalidate });
    return () => {
      tween.kill();
    };
  }, [active, still, invalidate]);

  useFrame((state) => {
    const v = view.current;
    const t = state.clock.elapsedTime;
    const drift = still ? 0 : 0.25;
    // Tall, narrow views (phones, the side column) step back so the whole station stays in frame.
    const aspect = (camera as PerspectiveCameraImpl).aspect || 1;
    const k = Math.min(2.4, Math.max(1, 1.45 / aspect));
    camera.position.set(v.tx + (v.px - v.tx) * k + Math.sin(t * 0.2) * drift, v.ty + (v.py - v.ty) * k + Math.sin(t * 0.13) * drift * 0.5, v.tz + (v.pz - v.tz) * k);
    camera.lookAt(v.tx, v.ty, v.tz);
  });
  return null;
}

function walkPath(): { path: [number, number][]; lowest: [number, number] | null } {
  const s = new Explorer(CURVE_DOC).sampleCurve(200);
  if (!s) return { path: [], lowest: null };
  const { min, max } = CURVE_DOC.space.x;
  const path = s.ys.flatMap((y, i) => (Number.isFinite(y) ? [[min + ((max - min) * i) / 199, y] as [number, number]] : []));
  let lowest: [number, number] | null = null;
  for (const p of path) if (!lowest || p[1] < lowest[1]) lowest = p;
  return { path, lowest };
}

/** A slow cursor that walks the plate's curve, so the touch light is seen moving on the home page. */
function useWalkingCursor(still: boolean) {
  const cursor = useRef<[number, number] | null>(null);
  // With reduced motion the light rests on the lowest point (the vertex of the parabola).
  const { path, lowest } = useMemo(() => walkPath(), []);
  useFrame((state) => {
    if (!path.length) return;
    if (still) {
      cursor.current = lowest;
      return;
    }
    const k = (Math.sin(state.clock.elapsedTime * 0.35) + 1) / 2;
    cursor.current = path[Math.round((0.1 + 0.8 * k) * (path.length - 1))]!;
  });
  return cursor;
}

/**
 * The tactile STEM world (ADR-043): five stations on a dark table of raised dots. Decorative;
 * the page lists every station in words. `active` is the station in view (null for the overview).
 */
export default function World({ active, still }: { active: number | null; still: boolean }) {
  const level = useRef(0.6);
  const walking = useWalkingCursor(still);
  const floor = useMemo(
    () => ({
      uActive: { value: new Vector2(0, 0) },
      uGlow: { value: 0 },
      uInk: { value: new Color("#0b0d12") },
      uPaper: { value: new Color(PAPER) },
      uWarm: { value: new Color(WARM) },
    }),
    [],
  );
  const at = active === null ? null : STATIONS[active]!.at;
  const lamp = at ?? [0, 0, -2];
  const floorMaterial = useRef<ShaderMaterial>(null);
  const [lampX, lampZ, glow] = [lamp[0], lamp[2], at ? 1 : 0.4];

  useFrame(() => {
    const u = floorMaterial.current?.uniforms;
    if (!u) return;
    (u.uActive!.value as Vector2).set(lampX, lampZ);
    u.uGlow!.value = glow;
  });

  const isActive = (id: string) => active !== null && STATIONS[active]!.id === id;
  const place = (id: string) => STATIONS.find((s) => s.id === id)!.at;

  return (
    <>
      <color attach="background" args={["#0b0d12"]} />
      <PerspectiveCamera makeDefault fov={35} near={0.5} far={260} />
      <CameraRig active={active} still={still} />
      <ambientLight intensity={0.35} />
      <directionalLight position={[-14, 9, 6]} intensity={1.8} />
      <pointLight position={[lamp[0], 6, lamp[2] + 3]} intensity={70} distance={20} decay={2} color={WARM} />

      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]}>
        <planeGeometry args={[140, 70]} />
        <shaderMaterial ref={floorMaterial} uniforms={floor} vertexShader={dotFieldVertex} fragmentShader={dotFieldFragment} />
      </mesh>

      <group position={place("curve")}>
        <CurveStation doc={CURVE_DOC} active={isActive("curve")} still={still} />
      </group>
      <group position={place("circuit")}>
        <CircuitStation doc={CIRCUIT_DOC} active={isActive("circuit")} still={still} />
      </group>
      <group position={place("plate")} scale={0.5}>
        <ReliefPlate doc={CURVE_DOC} cursor={null} cursorRef={walking} level={level} reducedMotion={still} />
      </group>
      <group position={place("braille")}>
        <BrailleStation doc={CURVE_DOC} active={isActive("braille")} />
      </group>
      <group position={place("classroom")}>
        <ClassroomStation active={isActive("classroom")} still={still} />
      </group>
    </>
  );
}
