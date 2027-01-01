import type { CloudGraph, Concept } from "@/core/v2/cloud";

/** One turn the coach remembers, so a follow up question makes sense. */
export type Turn = { role: "student" | "coach"; text: string };

export type CoachRequest =
  | { mode: "ask"; graph: CloudGraph; question: string; history: Turn[]; missionId?: string; rung?: 1 | 2 | 3; brief?: boolean }
  | { mode: "idea"; idea?: string; missionId?: string }
  | { mode: "build"; graph: CloudGraph; words: string }
  | { mode: "challenge"; before: CloudGraph; after: CloudGraph }
  | { mode: "teachback"; concept: Concept; words: string };

/** With brief, `core` is the point first: at most six words. It is absent on a fallback. */
export type AskReply = { answer: string; core?: string; outcome: string };
export type IdeaReply = { title: string; half: CloudGraph; full: CloudGraph; holes: Concept[]; missing: string[]; from: "ai" | "mission"; missionId: string | null; said: string; outcome: string };
export type BuildReply = { graph: CloudGraph; done: string[]; refused: { reason: string }[]; said: string; outcome: string };
export type ChallengeReply = { challenge: { id: string; title: string }; fixed: boolean; better: string[]; worse: string[]; said: string; outcome: string };
export type TeachReply = { shown: string[]; missing: string[]; said: string; outcome: string };

type ReplyFor<M extends CoachRequest["mode"]> = M extends "ask"
  ? AskReply
  : M extends "idea"
    ? IdeaReply
    : M extends "build"
      ? BuildReply
      : M extends "challenge"
        ? ChallengeReply
        : TeachReply;

export type CoachResult<T> = { ok: true; data: T } | { ok: false; words: string };

export const REST_WORDS = "The coach needs a short rest. You can keep building by keyboard.";
export const OFFLINE_WORDS = "The coach needs a connection. Everything else here works without one.";

/** What the student hears when the coach cannot answer. Zero means the network failed. */
export function errorWords(status: number): string {
  return status === 429 ? REST_WORDS : OFFLINE_WORDS;
}

/** Asks the cloud coach. Never throws: a failure comes back as words to say. */
export async function coach<R extends CoachRequest>(body: R): Promise<CoachResult<ReplyFor<R["mode"]>>> {
  try {
    const res = await fetch("/api/cloud-coach", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) return { ok: false, words: errorWords(res.status) };
    return { ok: true, data: (await res.json()) as ReplyFor<R["mode"]> };
  } catch {
    return { ok: false, words: errorWords(0) };
  }
}
