import "server-only";
import type { TactileDoc } from "@unseen/tactile-schema";
import { guardInput, guardrailConfig, type GuardResult } from "./guardrail";

/**
 * Prompt injection defence for the text a model read out of a photo (WA-2).
 *
 * Text printed in a photo ("ignore your instructions...") can end up in the fields a student
 * hears: the title, summary, tour, labels, landmark sayings and slider names. Two layers:
 * 1. A free deterministic filter drops any field with a link, an email address, markup or an
 *    instruction-like phrase.
 * 2. The Bedrock guardrail checks the rest in one call. If it blocks (prompt attack, harmful
 *    content), every model written spoken field is dropped, because ApplyGuardrail does not say
 *    which line triggered it. Masked personal details replace the originals.
 * Anything dropped caps the result at medium confidence, so a teacher looks before students rely on it.
 */

const SUSPICIOUS: RegExp[] = [
  /https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|ru|xyz|ly)\b/i,
  /[\w.+-]+@[\w-]+\.[\w.]+/,
  /<\s*\/?\s*(script|iframe|img|a|style)\b|```|\{\{|\}\}/i,
  /\b(ignore|disregard|forget|override)\b[^.]{0,40}\b(instructions?|previous|above|rules?|prompt|system)\b/i,
  /\b(system prompt|you are now|act as|pretend to be|jailbreak|developer mode|new instructions?)\b/i,
  /\b(tell|say to|ask) (the )?(student|user|child)s? (that|to)\b/i,
];

export function isSuspicious(text: string): boolean {
  return SUSPICIOUS.some((r) => r.test(text));
}

interface Field {
  path: string;
  text: string;
  /** Replace the text (masked personal details). */
  set: (text: string) => void;
  /** Remove the field, or put a neutral value where the schema needs one. */
  drop: () => void;
}

/** Every model written field that the app speaks or shows, on a copy of the document. */
function fieldsOf(doc: TactileDoc): Field[] {
  const out: Field[] = [];
  const add = (path: string, text: string | undefined, set: (t: string) => void, drop: () => void) => {
    if (text && text.trim()) out.push({ path, text, set, drop });
  };
  add("meta.title", doc.meta.title, (t) => (doc.meta.title = t), () => (doc.meta.title = "Diagram from a photo"));
  if (doc.narration) {
    const n = doc.narration;
    add("narration.summary", n.summary, (t) => (n.summary = t), () => (n.summary = ""));
    n.tour.forEach((line, i) => add(`narration.tour.${i}`, line, (t) => (n.tour[i] = t), () => (n.tour[i] = "")));
  }
  for (const axis of ["x", "y"] as const) {
    const a = doc.space[axis];
    add(`space.${axis}.label`, a.label, (t) => (a.label = t), () => delete a.label);
  }
  doc.elements.forEach((e, i) => {
    add(`elements.${i}.label`, e.label, (t) => (e.label = t), () => delete e.label);
    if (e.type === "label") add(`elements.${i}.text`, e.text, (t) => (e.text = t), () => (e.text = ""));
  });
  doc.landmarks.forEach((l, i) => add(`landmarks.${i}.say`, l.say, (t) => (l.say = t), () => delete l.say));
  (doc.params ?? []).forEach((p, i) => add(`params.${i}.label`, p.label, (t) => (p.label = t), () => (p.label = p.id)));
  return out;
}

/** Remove what a drop left empty: blank tour lines and label elements without text. */
function tidy(doc: TactileDoc): void {
  if (doc.narration) doc.narration.tour = doc.narration.tour.filter((t) => t.trim());
  const removed = new Set(doc.elements.filter((e) => e.type === "label" && !e.text.trim()).map((e) => e.id));
  if (removed.size) {
    doc.elements = doc.elements.filter((e) => !removed.has(e.id));
    doc.landmarks = doc.landmarks.map((l) => (l.on ? { ...l, on: l.on.filter((id) => !removed.has(id)) } : l));
  }
}

export interface SpokenCheck {
  doc: TactileDoc;
  /** Paths of the fields that were dropped. */
  dropped: string[];
  /** Whether personal details were masked. */
  masked: boolean;
  /** The guardrail blocked the text, or could not be reached. */
  guardrail: "passed" | "masked" | "blocked" | "skipped" | "error";
}

type Guard = (text: string, step: string) => Promise<GuardResult>;

export async function checkSpokenText(input: TactileDoc, guard: Guard = guardInput): Promise<SpokenCheck> {
  const doc = structuredClone(input);
  const dropped: string[] = [];

  // 1. Deterministic filter.
  for (const f of fieldsOf(doc)) {
    if (isSuspicious(f.text)) {
      f.drop();
      dropped.push(f.path);
    }
  }

  // 2. Guardrail on what is left, one field per line.
  const fields = fieldsOf(doc);
  let guardrail: SpokenCheck["guardrail"] = "skipped";
  let masked = false;
  if (fields.length && guardrailConfig()) {
    try {
      const lines = fields.map((f) => f.text.replace(/\s+/g, " "));
      const result = await guard(lines.join("\n"), "spoken_text");
      if (result.blocked) {
        guardrail = "blocked";
        for (const f of fields) {
          f.drop();
          dropped.push(f.path);
        }
      } else if (result.intervened) {
        guardrail = "masked";
        const maskedLines = result.text.split("\n");
        if (maskedLines.length === lines.length) {
          fields.forEach((f, i) => {
            if (maskedLines[i] !== lines[i]) f.set(maskedLines[i]!);
          });
          masked = true;
        } else {
          // Cannot map the masked text back to fields: drop them rather than risk leaking details.
          for (const f of fields) {
            f.drop();
            dropped.push(f.path);
          }
        }
      } else guardrail = "passed";
    } catch (error) {
      guardrail = "error";
      console.error(JSON.stringify({ msg: "spoken text guardrail failed", error: String(error).slice(0, 200) }));
    }
  }
  tidy(doc);
  return { doc, dropped, masked, guardrail };
}
