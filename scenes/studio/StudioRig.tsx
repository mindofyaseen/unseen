"use client";

import { Environment, Lightformer } from "@react-three/drei";

/** The obsidian stage every flagship scene stands on (ADR-046). */
export const OBSIDIAN = "#06070a";
export const AMBER = "#f59e0b";
export const CYAN = "#38bdf8";

/**
 * Studio lighting (ADR-046): no flat fill. The image is lit by a small baked environment of
 * light strips, the way a product shot is: a broad soft box overhead for the body, a narrow warm
 * amber strip raking from the left as the key rim, a cool cyan strip from the right as the fill
 * rim, and a low warm horizon line that catches every bevel. The gaps between strips stay black,
 * which is what gives edges their crisp highlights. Baked once (`frames={1}`), so the cost is one
 * 256 px cube map, then nothing per frame. One soft directional light adds direct shading.
 */
export default function StudioRig({ background = OBSIDIAN, strength = 1 }: { background?: string; strength?: number }) {
  return (
    <>
      <color attach="background" args={[background]} />
      <ambientLight intensity={0.03} />
      <directionalLight position={[-7, 11, 7]} intensity={0.9 * strength} color="#fff3e2" />
      <Environment resolution={256} frames={1} environmentIntensity={strength}>
        {/* Overhead soft box: the broad, even body light. */}
        <Lightformer form="rect" intensity={1.6} color="#fff6ea" position={[0, 10, 2]} scale={[14, 7, 1]} target={[0, 0, 0]} />
        {/* Warm key rim: a tall, narrow amber strip low on the left. */}
        <Lightformer form="rect" intensity={16} color={AMBER} position={[-10, 2.2, -3]} scale={[0.7, 14, 1]} target={[0, 0, 0]} />
        {/* Cool fill rim from the right. */}
        <Lightformer form="rect" intensity={11} color={CYAN} position={[10, 2, -2]} scale={[0.5, 12, 1]} target={[0, 0, 0]} />
        {/* A low warm horizon line behind: every bevel facing away from the camera catches it. */}
        <Lightformer form="rect" intensity={3} color={AMBER} position={[0, 1.2, -12]} scale={[22, 0.35, 1]} target={[0, 0, 0]} />
        {/* A faint cool card in front, so faces toward the viewer never crush to black. */}
        <Lightformer form="rect" intensity={0.5} color="#cfe8ff" position={[0, 3, 12]} scale={[16, 4, 1]} target={[0, 0, 0]} />
      </Environment>
    </>
  );
}
