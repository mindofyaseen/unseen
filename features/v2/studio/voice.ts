import { useEffect, useRef } from "react";
import { BRAIN_ACTION_EVENT, type BrainOffer } from "@/components/speak/actions";
import type { StudioOp } from "@/core/v2/voiceBrain";

/**
 * Voice: the site's voice brain offers a studio action ("check my path", "say more") and the panel
 * that owns it takes it here, exactly as the keyboard button would. The panel speaks for itself.
 */
export function useStudioVoice(op: StudioOp, run: () => void): void {
  const latest = useRef(run);
  useEffect(() => {
    latest.current = run;
  });
  useEffect(() => {
    const onOffer = (e: Event) => {
      const a = (e as CustomEvent<BrainOffer>).detail.action;
      if (a.kind !== "playground" || a.op !== op) return;
      e.preventDefault();
      latest.current();
    };
    addEventListener(BRAIN_ACTION_EVENT, onOffer);
    return () => removeEventListener(BRAIN_ACTION_EVENT, onOffer);
  }, [op]);
}
