"use client";

import { useEffect, useMemo, useRef } from "react";

/** What the home page HUD shows, read from the walking cursor (decorative; never announced). */
export type Telemetry = { hz: number; x: number; y: number; slope: number };
import { useFrame, useThree } from "@react-three/fiber";
import { PerspectiveCamera } from "@react-three/drei";
import { CatmullRomCurve3, Color, MathUtils, Vector2, Vector3, type PerspectiveCamera as PerspectiveCameraImpl, type ShaderMaterial } from "three";
import { Explorer, presetById, presets } from "@unseen/engine";
import { dotFieldFragment, dotFieldVertex } from "@/shaders/dotField";
import { BrailleStation, CircuitStation, ClassroomStation, CurveStation, PAPER, WARM } from "./Stations3D";
import { cameraFor, railT, STATIONS } from "./stations";
import { pitchFromY, slopeOf } from "./acoustics";
import { ReliefPlate } from "./TouchLightPlate";
import StudioRig, { OBSIDIAN } from "../studio/StudioRig";

const CURVE_DOC = presets().find((p) => p.category === "functions")!.doc;
const CIRCUIT_DOC = presetById("preset-series-circuit")?.doc ?? presets().find((p) => p.category === "circuits")!.doc;

/** The camera rail (ADR-049): the overview, then each station in order, as two smooth curves. */
// The rail opens on a low three quarter view down the table, so the stations recede in depth.
const HERO = { position: [-31, 12.5, 25] as const, target: [1, -0.5, -2] as const };
const POSES = [HERO, ...STATIONS.map((_, i) => cameraFor(i))];
const POSITION_RAIL = new CatmullRomCurve3(POSES.map((p) => new Vector3(...p.position)), false, "centripetal");
const TARGET_RAIL = new CatmullRomCurve3(POSES.map((p) => new Vector3(...p.target)), false, "centripetal");

/**
 * Flies the camera along the rail. `progress` follows the page's scroll (-1 is the overview over
 * the hero, 0 to 4 the stations, fractions in between); it is damped like a spring so the camera
 * glides after the scroll. A damped pointer parallax and a slightly tighter field of view at each
 * station add life. With reduced motion the camera cuts straight to the active station's pose,
 * with no parallax or lens change.
 */
function CameraRig({ active, still, progress }: { active: number | null; still: boolean; progress?: React.RefObject<number> }) {
  const invalidate = useThree((s) => s.invalidate);
  const view = useRef({ p: active === null ? -1 : active, ox: 0, oy: 0, started: false, at: new Vector3(), look: new Vector3() });
  const pointer = useRef({ x: 0, y: 0 });

  // With reduced motion the canvas draws on demand: a new station asks for one frame.
  useEffect(() => invalidate(), [active, still, invalidate]);

  useEffect(() => {
    if (still || !window.matchMedia?.("(hover: hover) and (pointer: fine)").matches) return;
    const move = (e: PointerEvent) => {
      pointer.current.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointer.current.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("pointermove", move, { passive: true });
    return () => window.removeEventListener("pointermove", move);
  }, [still]);

  useFrame((state, delta) => {
    const v = view.current;
    const { at, look } = v;
    const camera = state.camera as PerspectiveCameraImpl;
    const goal = still ? (active ?? -1) : (progress?.current ?? active ?? -1);
    v.p = still || !v.started ? goal : MathUtils.damp(v.p, goal, 3, delta);
    v.started = true;
    const t = railT(v.p);
    POSITION_RAIL.getPoint(t, at);
    TARGET_RAIL.getPoint(t, look);
    // Tall, narrow views (phones, the side column) step back so the whole station stays in frame.
    const k = Math.min(2.4, Math.max(1, 1.45 / (camera.aspect || 1)));
    at.sub(look).multiplyScalar(k).add(look);
    if (!still) {
      v.ox = MathUtils.damp(v.ox, pointer.current.x, 2.2, delta);
      v.oy = MathUtils.damp(v.oy, pointer.current.y, 2.2, delta);
      const time = state.clock.elapsedTime;
      at.x += v.ox * 1.1 + Math.sin(time * 0.21) * 0.15;
      at.y += -v.oy * 0.6 + Math.sin(time * 0.13) * 0.08;
      // A little tighter on a station, a little wider in between.
      const between = Math.abs(v.p - Math.round(v.p));
      const fov = MathUtils.damp(camera.fov, v.p < -0.5 ? 38 : 33 + between * 10, 3, delta);
      if (Math.abs(fov - camera.fov) > 1e-3) {
        camera.fov = fov;
        camera.updateProjectionMatrix();
      }
    }
    camera.position.copy(at);
    camera.lookAt(look);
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
export default function World({
  active,
  still,
  progress,
  telemetry,
}: {
  active: number | null;
  still: boolean;
  /** Scroll progress: -1 over the hero, then 0 to 4 through the stations. */
  progress?: React.RefObject<number>;
  /** Called a few times a second with the walking cursor's sound, for the HUD. */
  telemetry?: (t: Telemetry) => void;
}) {
  const level = useRef(0.6);
  const walking = useWalkingCursor(still);
  const reading = useRef<{ last: [number, number] | null; slope: number; next: number }>({ last: null, slope: 0, next: 0 });
  useFrame((state) => {
    const c = walking.current;
    const r = reading.current;
    if (!telemetry || !c || state.clock.elapsedTime < r.next) return;
    r.next = state.clock.elapsedTime + 0.12;
    if (r.last) r.slope = slopeOf(r.last, c, CURVE_DOC.space) ?? r.slope;
    r.last = [c[0], c[1]];
    telemetry({ hz: 110 * 2 ** (4 * pitchFromY(c[1], CURVE_DOC.space)), x: c[0], y: c[1], slope: r.slope });
  });
  const floor = useMemo(
    () => ({
      uActive: { value: new Vector2(0, 0) },
      uGlow: { value: 0 },
      uInk: { value: new Color(OBSIDIAN) },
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
      <StudioRig />
      <PerspectiveCamera makeDefault fov={35} near={0.5} far={260} />
      <CameraRig active={active} still={still} progress={progress} />
      {/* A warm lamp over the active station, on top of the studio rig. */}
      <pointLight position={[lamp[0], 6, lamp[2] + 3]} intensity={40} distance={18} decay={2} color={WARM} />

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
