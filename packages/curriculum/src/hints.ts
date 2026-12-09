import { speakPoint, speakable } from "@unseen/engine";
import type { Landmark, TactileDoc, Vec2 } from "@unseen/tactile-schema";
import type { Practice, Topic } from "./types";

/**
 * The Socratic hint ladder (F40, ADR-026). Three rungs, never the answer first:
 *   1 nudge:       how to listen, which keys to use; nothing about where the answer is
 *   2 hint:        what kind of thing to listen for and roughly where; no exact values
 *   3 worked step: the exact step to take, with the value
 * Every rung is built from the topic's own hand built facts, so a hint can never be wrong and
 * works with no network and no model. The AI tutor (server/ai/tutor.ts) phrases follow up
 * answers at the same rung, and falls back to these lines.
 */

export type HintRung = 1 | 2 | 3;

export interface Hint {
  rung: HintRung;
  text: string;
}

const KIND_WORDS: Record<Landmark["kind"], string> = {
  vertex: "a vertex, where the curve turns",
  root: "a root, where the curve crosses zero height",
  intercept: "an intercept, where the curve crosses an axis",
  intersection: "a crossing, where two curves meet",
  max: "a high point",
  min: "a low point",
  inflection: "a point where the bend changes direction",
  node: "a junction",
  corner: "a corner",
  custom: "a key point",
};

const same = (a: Vec2, b: Vec2) => Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9;

function landmarkAt(doc: TactileDoc, at: Vec2): Landmark | undefined {
  return doc.landmarks.find((l) => same(l.at, at));
}

function elementLabel(doc: TactileDoc, id: string): string {
  const e = doc.elements.find((x) => x.id === id);
  return speakable(e?.label ?? id);
}

/** Left, middle or right of the plot, and high, middle or low: a region, never a value. */
function region(doc: TactileDoc, at: Vec2): string {
  const third = (v: number, min: number, max: number) => {
    const t = (v - min) / (max - min || 1);
    return t < 1 / 3 ? 0 : t > 2 / 3 ? 2 : 1;
  };
  const h = ["left", "middle", "right"][third(at[0], doc.space.x.min, doc.space.x.max)]!;
  const v = ["low", "middle", "high"][third(at[1], doc.space.y.min, doc.space.y.max)]!;
  if (h === "middle" && v === "middle") return "near the middle of the diagram";
  if (h === "middle") return `in the ${v} middle part of the diagram`;
  if (v === "middle") return `on the ${h} side, at middle height`;
  return `on the ${h} side, ${v} down`.replace("high down", "high up");
}

const pointWords = (doc: TactileDoc, at: Vec2) => {
  const l = landmarkAt(doc, at);
  const on = l?.on?.length ? ` on ${l.on.map((id) => elementLabel(doc, id)).join(" and ")}` : "";
  return `${l ? KIND_WORDS[l.kind] : "a key point"}${on}`;
};

const NUDGE_LISTEN = "Move with the left and right arrow keys and listen to the pitch: higher pitch means higher up. Press L to jump from one key point to the next; each one has its own sound and says what it is.";

export function hintFor(topic: Topic, practice: Practice, rung: HintRung): Hint {
  const doc = topic.doc;
  const t = (practice.task.target ?? {}) as Record<string, unknown>;
  switch (practice.task.kind) {
    case "move_landmark": {
      const at = t.at as Vec2;
      const l = landmarkAt(doc, at);
      if (rung === 1) return { rung, text: `${NUDGE_LISTEN} Stop when you think you are on the right one, then submit.` };
      if (rung === 2) return { rung, text: `You are looking for ${pointWords(doc, at)}. It is ${region(doc, at)}. Press L until you hear a point like that.` };
      const said = speakable(l?.say ?? "").replace(/[.\s]+$/, "");
      const step = said ? `press L until you hear "${said}". That point is at ${speakPoint(at)}.` : `move to ${speakPoint(at)}.`;
      return { rung, text: `Worked step: ${step} Stay there and submit.` };
    }
    case "mark_points": {
      const pts = t.points as Vec2[];
      if (rung === 1) return { rung, text: `${NUDGE_LISTEN} When you are on a point you want, press M to mark it. U takes back the last mark.` };
      if (rung === 2) return { rung, text: `Mark ${pts.length} points. Look for ${pts.map((p) => `${pointWords(doc, p)}, ${region(doc, p)}`).join("; and ")}.` };
      return { rung, text: `Worked step: press L to reach each of these and press M on it: ${pts.map((p) => speakPoint(p)).join("; then ")}. Then submit.` };
    }
    case "set_params": {
      const values = t.values as Record<string, number>;
      const parts = Object.entries(values).map(([id, want]) => {
        const p = doc.params.find((q) => q.id === id)!;
        return { label: speakable(p.label ?? id), want, now: p.value, min: p.min, max: p.max };
      });
      if (rung === 1) return { rung, text: "Find the slider for this diagram and change it a little at a time. After each change, move along the curve and listen to how the sound changes." };
      if (rung === 2)
        return { rung, text: parts.map((p) => `${p.label} goes from ${p.min} to ${p.max}. It starts at ${p.now}; the task needs it ${p.want > p.now ? "higher" : p.want < p.now ? "lower" : "where it started"}.`).join(" ") };
      return { rung, text: `Worked step: set ${parts.map((p) => `${p.label} to ${p.want}`).join(" and ")}. Then submit.` };
    }
    case "connect": {
      const edges = t.edges as [string, string][];
      if (rung === 1) return { rung, text: "Press L to move between the junctions. On one junction press C, then go to the other and press C again to join them. U takes back the last connection." };
      if (rung === 2) return { rung, text: `Make ${edges.length} connection${edges.length === 1 ? "" : "s"}. Start from ${elementLabel(doc, edges[0]![0])}.` };
      return { rung, text: `Worked step: connect ${edges.map(([a, b]) => `${elementLabel(doc, a)} to ${elementLabel(doc, b)}`).join("; then ")}. Then submit.` };
    }
    case "free":
      return { rung, text: "Explore the diagram and describe what you find. Your teacher will read it." };
  }
}

/**
 * Spoken forms of the task's answer. Below rung 3 a tutor answer that says any of these gave the
 * answer away, so it is replaced with the ladder's own hint.
 */
export function answerPhrases(topic: Topic, practice: Practice): string[] {
  const t = (practice.task.target ?? {}) as Record<string, unknown>;
  switch (practice.task.kind) {
    case "move_landmark":
      return [speakPoint(t.at as Vec2)];
    case "mark_points":
      return (t.points as Vec2[]).map((p) => speakPoint(p));
    case "set_params":
      return Object.entries(t.values as Record<string, number>).flatMap(([id, v]) => {
        const p = topic.doc.params.find((q) => q.id === id);
        return p ? [`${speakable(p.label ?? id)} to ${v}`, `${id} to ${v}`] : [];
      });
    default:
      return [];
  }
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** True when the text states the answer (case and spacing ignored). */
export function givesAnswerAway(text: string, phrases: string[]): boolean {
  const n = norm(text);
  return phrases.some((p) => p.length > 0 && n.includes(norm(p)));
}

export function practiceById(topic: Topic, practiceId: string): Practice | undefined {
  return topic.practice.find((p) => p.id === practiceId);
}
