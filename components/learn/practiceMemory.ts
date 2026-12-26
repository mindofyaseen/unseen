"use client";

import { useSessionState } from "@/components/ui/useSessionState";

/**
 * The practice a learner left open on a topic, for this tab (Motion Guide, "Returning from the Lab
 * restores this task, its permitted hints"): which task is open and how many hints each task has had.
 */
export interface PracticeMemory {
  open: string | null;
  hints: Record<string, number>;
}

const EMPTY: PracticeMemory = { open: null, hints: {} };

function parse(v: unknown): PracticeMemory | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Partial<PracticeMemory>;
  return {
    open: typeof o.open === "string" ? o.open : null,
    hints: o.hints && typeof o.hints === "object" ? o.hints : {},
  };
}

export function usePracticeMemory(
  topicId: string,
): [PracticeMemory, (next: PracticeMemory) => void] {
  return useSessionState(`unseen.practice:${topicId}`, EMPTY, parse);
}
