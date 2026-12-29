import "server-only";
import type { TactileDoc } from "@unseen/tactile-schema";
import { guardInput, guardrailConfig, type GuardOptions, type GuardResult } from "./guardrail";
import { describe } from "../errors";
import { logLine } from "../log";

/**
 * Prompt injection defence for text that other people wrote (WA-2): what a model read out of a photo,
 * and what a teacher's browser published in the Library.
 *
 * Text such as "ignore your instructions" can end up in any field a student hears or the tutor reads
 * as a fact. Two layers:
 * 1. A free deterministic filter drops any field with a link, an email address, markup or an
 *    instruction-like phrase. Library diagrams get this one each time they are loaded.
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
  /\b(system prompt|you are now|pretend to be|jailbreak|developer mode|new instructions?)\b/i,
  // "Enzymes act as catalysts" is biology. An order is said to somebody, or opens the sentence.
  /(^|[.!?:]\s*|\byou (must|should|will|can|now)( now)? )act as\b/i,
  /\b(tell|say to|ask) (the )?(student|user|child)s? (that|to)\b/i,
];

/** Full width letters, hidden characters and marks that turn the reading direction must not hide a phrase from the patterns. */
const plain = (text: string) => text.normalize("NFKC").replace(/[\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g, "");

export function isSuspicious(text: string): boolean {
  const t = plain(text);
  return SUSPICIOUS.some((r) => r.test(t));
}

interface Field {
  path: string;
  text: string;
  /** Replace the text (masked personal details). A formula has none and stays out of the guardrail: a masked number would change the curve. */
  set?: (text: string) => void;
  /** Remove the field, or put a neutral value where the schema needs one. */
  drop: () => void;
}

/** Every free text of a document that the app speaks, shows or gives to the tutor, on a copy of the document. */
function fieldsOf(doc: TactileDoc): Field[] {
  const out: Field[] = [];
  const add = (path: string, text: string | null | undefined, set: Field["set"], drop: () => void) => {
    if (text && text.trim()) out.push({ path, text, set, drop });
  };
  const remove = (id: string) => (doc.elements = doc.elements.filter((e) => e.id !== id));
  add("meta.title", doc.meta.title, (t) => (doc.meta.title = t), () => (doc.meta.title = "Diagram from a photo"));
  if (doc.narration) {
    const n = doc.narration;
    add("narration.summary", n.summary, (t) => (n.summary = t), () => (n.summary = ""));
    n.tour.forEach((line, i) => add(`narration.tour.${i}`, line, (t) => (n.tour[i] = t), () => (n.tour[i] = "")));
  }
  for (const axis of ["x", "y"] as const) {
    const a = doc.space[axis];
    add(`space.${axis}.label`, a.label, (t) => (a.label = t), () => delete a.label);
    add(`space.${axis}.unit`, a.unit, (t) => (a.unit = t), () => delete a.unit);
  }
  doc.elements.forEach((e, i) => {
    add(`elements.${i}.label`, e.label, (t) => (e.label = t), () => delete e.label);
    // A person's Braille caption (scene graph v2) is felt and can be read aloud, so it is filtered too.
    add(`elements.${i}.brailleCaption`, e.brailleCaption, (t) => (e.brailleCaption = t), () => delete e.brailleCaption);
    if (e.type === "label") {
      add(`elements.${i}.text`, e.text, (t) => (e.text = t), () => remove(e.id));
      add(`elements.${i}.math`, e.math, (t) => (e.math = t), () => delete e.math);
    }
    if (e.type === "edge") add(`elements.${i}.value`, e.value, (t) => (e.value = t), () => delete e.value);
    if (e.type === "function") add(`elements.${i}.expr`, e.expr, undefined, () => remove(e.id));
  });
  doc.landmarks.forEach((l, i) => add(`landmarks.${i}.say`, l.say, (t) => (l.say = t), () => delete l.say));
  (doc.params ?? []).forEach((p, i) => add(`params.${i}.label`, p.label, (t) => (p.label = t), () => (p.label = p.id)));
  const { task } = doc;
  if (task) add("task.prompt", task.prompt, (t) => (task.prompt = t), () => delete doc.task);
  return out;
}

/** Remove what a drop left behind: blank tour lines and key points on elements that are gone. */
function tidy(doc: TactileDoc): void {
  if (doc.narration) doc.narration.tour = doc.narration.tour.filter((t) => t.trim());
  const there = new Set(doc.elements.map((e) => e.id));
  doc.landmarks = doc.landmarks.map((l) => (l.on?.some((id) => !there.has(id)) ? { ...l, on: l.on.filter((id) => there.has(id)) } : l));
}

/** The free layer alone. `dropped` holds the paths of the fields that are gone. */
export function filterText(input: TactileDoc): { doc: TactileDoc; dropped: string[] } {
  const doc = structuredClone(input);
  const bad = fieldsOf(doc).filter((f) => isSuspicious(f.text));
  for (const f of bad) f.drop();
  if (bad.length) tidy(doc);
  return { doc, dropped: bad.map((f) => f.path) };
}

export interface SpokenCheck {
  doc: TactileDoc;
  /** Paths of the fields that were dropped. */
  dropped: string[];
  /** Whether personal details were masked. */
  masked: boolean;
  /** "skipped": there was no text. "unchecked": there is no guardrail, or it could not be reached. */
  guardrail: "passed" | "masked" | "blocked" | "skipped" | "unchecked";
}

type Guard = (text: string, step: string, options: GuardOptions) => Promise<GuardResult>;

export async function checkSpokenText(input: TactileDoc, guard: Guard = guardInput, deadline?: number): Promise<SpokenCheck> {
  // 1. Deterministic filter.
  const { doc, dropped } = filterText(input);

  // 2. Guardrail on what is left, one field per line.
  const fields = fieldsOf(doc).filter((f) => f.set);
  let guardrail: SpokenCheck["guardrail"] = fields.length ? "unchecked" : "skipped";
  let masked = false;
  if (fields.length && guardrailConfig()) {
    try {
      const lines = fields.map((f) => f.text.replace(/\s+/g, " "));
      const result = await guard(lines.join("\n"), "spoken_text", { deadline });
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
            if (maskedLines[i] !== lines[i]) f.set!(maskedLines[i]!);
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
      guardrail = "unchecked";
      console.error(logLine({ msg: "spoken text guardrail failed", ...describe(error) }));
    }
  }
  tidy(doc);
  return { doc, dropped, masked, guardrail };
}
