"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { RoundedBox } from "@react-three/drei";
import { CatmullRomCurve3, Matrix4, QuadraticBezierCurve3, Quaternion, Vector3, type InstancedMesh, type Mesh } from "three";
import { brailleGraph } from "@unseen/braille";
import { Explorer } from "@unseen/engine";
import type { TactileDoc } from "@unseen/tactile-schema";
import { ANODIZED, BRUSHED, CERAMIC, microRoughness } from "../studio/materials";
import { AMBER, CYAN } from "../studio/StudioRig";

/**
 * The 3D stations of the tactile STEM world (ADR-043). Decorative: each one mirrors a real
 * feature that the page names in words. Continuous motion stops when `still` is true
 * (reduced motion): every station then shows one meaningful frame.
 */

export const PAPER = "#e9e4d8";
export const WARM = AMBER;
const COOL = CYAN;

/** The curve of a document as world points, x in [-w/2, w/2], height in [lift, lift + h]. */
export function curvePoints(doc: TactileDoc, w = 6, h = 3.2, lift = 0.3, n = 120): Vector3[] {
  const s = new Explorer(doc).sampleCurve(n);
  if (!s) return [];
  const span = s.yMax - s.yMin || 1;
  return s.ys.flatMap((y, i) => (Number.isFinite(y) && y >= s.yMin && y <= s.yMax ? [new Vector3(-w / 2 + (w * i) / (n - 1), lift + (h * (y - s.yMin)) / span, 0)] : []));
}

/** A dark anodized plinth with bevelled edges that catch the studio's rim lights. */
function Paper({ size }: { size: [number, number, number] }) {
  return (
    <RoundedBox args={size} radius={Math.min(0.05, size[1] / 2.2)} smoothness={4} position={[0, size[1] / 2, 0]}>
      <meshPhysicalMaterial {...ANODIZED} onBeforeCompile={microRoughness} />
    </RoundedBox>
  );
}

/** A rod between two points, used for wires, circuit symbols and arcs. */
function Rod({ a, b, r = 0.06, glow = 0 }: { a: Vector3; b: Vector3; r?: number; glow?: number }) {
  const { position, quaternion, length } = useMemo(() => {
    const dir = new Vector3().subVectors(b, a);
    return {
      position: new Vector3().addVectors(a, b).multiplyScalar(0.5),
      quaternion: new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir.clone().normalize()),
      length: dir.length(),
    };
  }, [a, b]);
  return (
    <mesh position={position} quaternion={quaternion}>
      <cylinderGeometry args={[r, r, length, 14]} />
      <meshPhysicalMaterial {...CERAMIC} emissive={WARM} emissiveIntensity={glow} onBeforeCompile={microRoughness} />
    </mesh>
  );
}

/** Station 1: the curve as a raised line with a bead that travels along it, as the sound cursor does. */
export function CurveStation({ doc, active, still }: { doc: TactileDoc; active: boolean; still: boolean }) {
  const points = useMemo(() => curvePoints(doc), [doc]);
  const curve = useMemo(() => (points.length > 1 ? new CatmullRomCurve3(points) : null), [points]);
  const lowest = useMemo(() => points.reduce((m, p) => (p.y < m.y ? p : m), points[0] ?? new Vector3()), [points]);
  const bead = useRef<Mesh>(null);
  useFrame((state) => {
    if (!bead.current || !curve) return;
    if (still) bead.current.position.copy(lowest);
    else bead.current.position.copy(curve.getPointAt((state.clock.elapsedTime * 0.12) % 1));
  });
  if (!curve) return null;
  return (
    <group>
      <Paper size={[7.4, 0.12, 2.2]} />
      <mesh>
        <tubeGeometry args={[curve, 240, 0.07, 14, false]} />
        <meshPhysicalMaterial {...CERAMIC} emissive={WARM} emissiveIntensity={active ? 0.35 : 0.05} onBeforeCompile={microRoughness} />
      </mesh>
      <mesh ref={bead} position={lowest}>
        <sphereGeometry args={[0.2, 32, 20]} />
        <meshPhysicalMaterial color={WARM} emissive={WARM} emissiveIntensity={1.6} roughness={0.2} clearcoat={1} />
      </mesh>
    </group>
  );
}

/** Station 2: a series circuit on the table, with pulses of current travelling round the loop. */
export function CircuitStation({ doc, active, still }: { doc: TactileDoc; active: boolean; still: boolean }) {
  const { nodes, parts, loop } = useMemo(() => {
    const ns = doc.elements.filter((e) => e.type === "node") as { id: string; at: [number, number] }[];
    const xs = ns.map((n) => n.at[0]);
    const ys = ns.map((n) => n.at[1]);
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    const k = 6 / Math.max(1, Math.max(...xs) - Math.min(...xs));
    const pos = new Map(ns.map((n) => [n.id, new Vector3((n.at[0] - cx) * k, 0.3, -(n.at[1] - cy) * k)]));
    const edges = doc.elements.filter((e) => e.type === "edge") as { from: string; to: string; component?: string }[];
    const parts = edges.flatMap((e) => {
      const a = pos.get(e.from);
      const b = pos.get(e.to);
      if (!a || !b) return [];
      if (e.component === "resistor") {
        const d = new Vector3().subVectors(b, a);
        const side = new Vector3(-d.z, 0, d.x).normalize().multiplyScalar(0.25);
        const pts = Array.from({ length: 11 }, (_, i) => {
          const p = a.clone().addScaledVector(d, 0.3 + (0.4 * i) / 10);
          return i === 0 || i === 10 ? p : p.addScaledVector(side, i % 2 ? 1 : -1);
        });
        return [[a, pts[0]!], ...pts.slice(1).map((p, i) => [pts[i]!, p]), [pts[10]!, b]] as [Vector3, Vector3][];
      }
      if (e.component === "battery") {
        const d = new Vector3().subVectors(b, a);
        const m1 = a.clone().addScaledVector(d, 0.45);
        const m2 = a.clone().addScaledVector(d, 0.55);
        const side = new Vector3(-d.z, 0, d.x).normalize();
        return [
          [a, m1],
          [m2, b],
          [m1.clone().addScaledVector(side, 0.5), m1.clone().addScaledVector(side, -0.5)],
          [m2.clone().addScaledVector(side, 0.25), m2.clone().addScaledVector(side, -0.25)],
        ] as [Vector3, Vector3][];
      }
      return [[a, b]] as [Vector3, Vector3][];
    });
    const loop = edges.map((e) => pos.get(e.from)).filter((p): p is Vector3 => !!p);
    return { nodes: [...pos.values()], parts, loop };
  }, [doc]);
  const path = useMemo(() => (loop.length > 2 ? new CatmullRomCurve3(loop, true, "catmullrom", 0) : null), [loop]);
  const pulses = useRef<(Mesh | null)[]>([]);
  useFrame((state) => {
    if (!path) return;
    pulses.current.forEach((m, i) => {
      if (!m) return;
      const t = (i / 6 + (still ? 0 : state.clock.elapsedTime * 0.08)) % 1;
      m.position.copy(path.getPointAt(t));
    });
  });
  return (
    <group>
      <Paper size={[8, 0.12, 5]} />
      {parts.map(([a, b], i) => (
        <Rod key={i} a={a} b={b} glow={active ? 0.25 : 0.05} />
      ))}
      {nodes.map((p, i) => (
        <mesh key={i} position={p}>
          <sphereGeometry args={[0.16, 24, 16]} />
          <meshPhysicalMaterial {...BRUSHED} />
        </mesh>
      ))}
      {Array.from({ length: 6 }, (_, i) => (
        <mesh
          key={i}
          ref={(m) => {
            pulses.current[i] = m;
          }}
        >
          <sphereGeometry args={[0.1, 12, 8]} />
          <meshStandardMaterial color={COOL} emissive={COOL} emissiveIntensity={active ? 2 : 0.8} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

/** Station 4: the curve as one line of 8-dot Braille cells, the way a refreshable display shows it. */
export function BrailleStation({ doc, active }: { doc: TactileDoc; active: boolean }) {
  const dots = useMemo(() => {
    const s = new Explorer(doc).sampleCurve(40);
    if (!s) return [];
    const line = brailleGraph(s.ys, { cells: 20, yMin: s.yMin, yMax: s.yMax });
    const rows = [0x01, 0x02, 0x04, 0x40, 0x08, 0x10, 0x20, 0x80];
    return [...line].flatMap((ch, c) => {
      const bits = ch.charCodeAt(0) - 0x2800;
      return rows.flatMap((bit, k) => (bits & bit ? [[-6.2 + c * 0.62 + (k >= 4 ? 0.25 : 0), 0.16, -0.38 + (k % 4) * 0.25] as [number, number, number]] : []));
    });
  }, [doc]);
  const mesh = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const mat = new Matrix4();
    dots.forEach((p, i) => m.setMatrixAt(i, mat.makeTranslation(p[0], p[1], p[2])));
    m.instanceMatrix.needsUpdate = true;
  }, [dots]);
  return (
    <group>
      <Paper size={[13.4, 0.14, 2]} />
      <instancedMesh ref={mesh} args={[undefined, undefined, Math.max(1, dots.length)]}>
        <sphereGeometry args={[0.085, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshPhysicalMaterial {...CERAMIC} emissive={WARM} emissiveIntensity={active ? 0.22 : 0.02} onBeforeCompile={microRoughness} />
      </instancedMesh>
    </group>
  );
}

/** Station 5: one teacher and a ring of students; a change from the teacher travels to every student. */
export function ClassroomStation({ active, still }: { active: boolean; still: boolean }) {
  const students = useMemo(() => Array.from({ length: 8 }, (_, i) => new Vector3(Math.cos((i / 8) * Math.PI * 2) * 3.4, 0.35, Math.sin((i / 8) * Math.PI * 2) * 2.2)), []);
  const arcs = useMemo(() => students.map((s) => new QuadraticBezierCurve3(new Vector3(0, 1.3, 0), new Vector3(s.x / 2, 2.4, s.z / 2), s)), [students]);
  const pulses = useRef<(Mesh | null)[]>([]);
  useFrame((state) => {
    pulses.current.forEach((m, i) => {
      if (!m) return;
      const t = still ? 0.5 : (state.clock.elapsedTime * 0.35) % 1;
      m.position.copy(arcs[i]!.getPoint(t));
    });
  });
  return (
    <group>
      <Paper size={[8.4, 0.12, 5.6]} />
      <mesh position={[0, 0.7, 0]}>
        <cylinderGeometry args={[0.45, 0.6, 1.2, 40]} />
        <meshPhysicalMaterial {...CERAMIC} emissive={WARM} emissiveIntensity={active ? 0.3 : 0.06} onBeforeCompile={microRoughness} />
      </mesh>
      {students.map((p, i) => (
        <mesh key={i} position={p}>
          <sphereGeometry args={[0.32, 32, 20]} />
          <meshPhysicalMaterial {...CERAMIC} onBeforeCompile={microRoughness} />
        </mesh>
      ))}
      {arcs.map((a, i) => (
        <mesh key={i}>
          <tubeGeometry args={[a, 32, 0.025, 6, false]} />
          <meshStandardMaterial color={COOL} emissive={COOL} emissiveIntensity={0.4} transparent opacity={0.5} />
        </mesh>
      ))}
      {arcs.map((_, i) => (
        <mesh
          key={i}
          ref={(m) => {
            pulses.current[i] = m;
          }}
        >
          <sphereGeometry args={[0.09, 12, 8]} />
          <meshStandardMaterial color={WARM} emissive={WARM} emissiveIntensity={active ? 2.2 : 0.9} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}
