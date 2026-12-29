import { PAUSE, type ProsodyPart } from "../prosody/prosody";

/**
 * The working memory guard (Unseen 2.0, neuro rules). Sweller's cognitive load theory and Cowan
 * 2001 put working memory near four chunks, so the app never says more than four facts in one
 * breath. The explorer already tells at most four key points at once (MOST_TOLD in the engine);
 * this module gives the same rule to the Document Reader Conductor, the Tutor and the Cloud Mentor.
 *
 * Structural pauses: a pause that marks a fraction, a power or a bracket is held between 250 and
 * 500 ms. Shorter and the ear misses the boundary, longer and the listener loses the start of the
 * formula. The pause before "equals" stays long (800 ms): the two sides of an equation are two
 * thoughts, and a long pause there is the one cue every reader agrees on. Pauses between the terms
 * of a sum keep their short 200 ms: they are not structure, only rhythm.
 */

export const MAX_BREATH = 4;

/** Silence between two breaths, in ms. */
export const BREATH_PAUSE_MS = PAUSE.long;

export const STRUCTURAL_PAUSE = { minMs: 250, maxMs: 500 } as const;

/** Split facts into breaths of at most `max` facts, as even as possible (5 facts become 3 and 2). */
export function chunkFacts(facts: readonly string[], max: number = MAX_BREATH): string[][] {
  const size = Math.max(1, Math.min(MAX_BREATH, Math.floor(Number.isFinite(max) ? max : MAX_BREATH)));
  const clean = facts.map((f) => f.trim()).filter((f) => f.length > 0);
  if (!clean.length) return [];
  const count = Math.ceil(clean.length / size);
  const base = Math.floor(clean.length / count);
  const extra = clean.length % count;
  const out: string[][] = [];
  let i = 0;
  for (let b = 0; b < count; b++) {
    const n = base + (b < extra ? 1 : 0);
    out.push(clean.slice(i, i + n));
    i += n;
  }
  return out;
}

/** Throws when a breath is empty or holds more than `max` facts. */
export function assertBreaths(breaths: readonly (readonly string[])[], max: number = MAX_BREATH): void {
  const limit = Math.min(MAX_BREATH, max);
  breaths.forEach((b, i) => {
    if (!b.length) throw new Error(`Breath ${i + 1} is empty.`);
    if (b.length > limit) throw new Error(`Breath ${i + 1} has ${b.length} facts. The most is ${limit}.`);
  });
}

const sentence = (s: string) => (/[.!?]$/.test(s) ? s : `${s}.`);

/** Breaths as spoken parts: the facts of one breath in one part, then a long pause. */
export function spokenBreaths(breaths: readonly (readonly string[])[], pauseMs: number = BREATH_PAUSE_MS): ProsodyPart[] {
  assertBreaths(breaths);
  return breaths.map((b, i) => ({
    text: b.map(sentence).join(" "),
    pauseMs: i < breaths.length - 1 ? pauseMs : 0,
    depth: 0,
  }));
}

/** Words of the prosody compiler that open or close a structure. */
const OPENERS = new Set(["the fraction", "the quantity", "to the power of"]);
const CLOSERS = new Set(["end fraction", "end quantity", "end power", "end root", "end", "over", "squared", "cubed"]);
const isStructural = (text: string) => OPENERS.has(text) || CLOSERS.has(text);

const clampStructural = (ms: number) => Math.min(STRUCTURAL_PAUSE.maxMs, Math.max(STRUCTURAL_PAUSE.minMs, ms));

/**
 * The same parts with structural pauses held in 250 to 500 ms. A pause is structural when it sits
 * next to a structure word or where the depth changes. The pause before "equals" and the pause
 * after the last part are left as they are.
 */
export function withStructuralPauses(parts: readonly ProsodyPart[]): ProsodyPart[] {
  return parts.map((p, i) => {
    const next = parts[i + 1];
    if (!next) return { ...p };
    if (next.text === "equals") return { ...p, pauseMs: Math.max(p.pauseMs, PAUSE.long) };
    const opener = OPENERS.has(p.text);
    const boundary = p.pauseMs > 0 && (isStructural(p.text) || isStructural(next.text) || p.depth !== next.depth);
    if (opener || boundary) return { ...p, pauseMs: clampStructural(p.pauseMs) };
    return { ...p };
  });
}
