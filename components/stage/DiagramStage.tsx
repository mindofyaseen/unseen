"use client";

import { useDeferredValue } from "react";
import dynamic from "next/dynamic";
import type { ToneFrame } from "@unseen/engine";
import type { TactileDoc } from "@unseen/tactile-schema";
import DiagramCanvas from "@/app/_preview/DiagramCanvas";
import type { Mark } from "@/scenes/diagram/DiagramScene";
import { useStage } from "./Stage";
import StageView from "./StageView";

const DiagramScene = dynamic(() => import("@/scenes/diagram/DiagramScene"), { ssr: false });

/**
 * Any Tactile document as its 3D relief plate with the sound made visible (ADR-044). With no
 * WebGL the flat 2D drawing shows instead. Decorative either way: the page and the engine's
 * live regions carry every fact. Slider changes rebuild the plate at low priority.
 */
export default function DiagramStage({
  doc,
  params,
  cursor,
  tone,
  trail,
  marks,
  height = 380,
}: {
  doc: TactileDoc;
  params?: Record<string, number>;
  cursor: [number, number] | null;
  tone?: React.RefObject<ToneFrame | null>;
  trail?: readonly (readonly [number, number])[];
  marks?: readonly Mark[];
  height?: number;
}) {
  const { reducedMotion } = useStage();
  const deferredParams = useDeferredValue(params);
  return (
    <div style={{ height }} className="diagram-stage">
      <StageView
        className="diagram-stage-view"
        fallback={<DiagramCanvas doc={doc} params={params} cursor={cursor} trail={trail} marks={marks} height={height} />}
      >
        <DiagramScene doc={doc} params={deferredParams} cursor={cursor} tone={tone} trail={trail} marks={marks} still={reducedMotion} />
      </StageView>
    </div>
  );
}
