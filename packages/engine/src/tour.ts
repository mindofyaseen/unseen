import type { TactileDoc } from "@unseen/tactile-schema";
import { speakPlace } from "./analysis";

/**
 * A guided audio tour of a diagram: a short spoken walk through it, step by step.
 * Steps tied to a place carry `at`, so a player can move the sound cursor there while the
 * narrator speaks (the student hears the voice and the landmark sound together).
 * The same steps drive Amazon Polly narration and the browser voice fallback.
 */

export interface TourStep {
  text: string;
  /** Where this step is on the diagram, when it is about one place. */
  at?: [number, number];
}

export interface TourOptions {
  /** Replaces the title in the opening step (for example when the title came from a user). */
  title?: string;
  /** At most this many steps. Default 30. */
  maxSteps?: number;
}

const MAX_TEXT = 300;

const FUNCTION_WORDS: Record<string, string> = { sin: "sine", cos: "cosine", tan: "tangent", sqrt: "the square root", ln: "the natural log", log: "the log", abs: "the absolute value" };

/**
 * Math written in print ("y = x^2 - 4x + 3") as a narrator should say it
 * ("y equals x squared minus 4 x plus 3"). Plain sentences pass through unchanged.
 */
export function speakable(text: string): string {
  return text
    .replace(/\b(sin|cos|tan|sqrt|ln|log|abs)\(([^()]*)\)/g, (_, f: string, arg: string) => `${FUNCTION_WORDS[f]} of ${arg}`)
    .replace(/\^2(?![\d.])/g, " squared")
    .replace(/\^3(?![\d.])/g, " cubed")
    .replace(/\^\(([^()]*)\)/g, " to the power $1")
    .replace(/\^(-?[\w.]+)/g, " to the power $1")
    .replace(/(^|[\s(,])-(?=\s*[\d.a-z])/g, "$1minus ")
    .replace(/\s=\s/g, " equals ")
    .replace(/\s\+\s/g, " plus ")
    .replace(/\s?\*\s?/g, " times ")
    // "km/h" is a unit and "and/or" is prose. Only numbers, brackets and single letters are divided.
    .replace(/\b(km|cm|mm|m|kg|g|mg|J|N|C|V|W|L|mol|rad|kJ|kN|kW)\/(h|s|m|kg|K|C|mol|min|L|day|year)\b/g, "$1 per $2")
    .replace(/(?<=\d|\)|\bsquared|\bcubed|(?<![A-Za-z])[A-Za-z])\s?\/\s?(?=\d|\(|[A-Za-z](?![A-Za-z])|(?:sine|cosine|tangent|the) )/g, " over ")
    .replace(/\b(\d+)([a-z])\b/g, "$1 $2")
    .replace(/\s+/g, " ")
    .trim();
}

const clean = (s: string) => speakable(s.replace(/\s+/g, " ").trim()).slice(0, MAX_TEXT);

export function buildTour(doc: TactileDoc, options: TourOptions = {}): TourStep[] {
  const max = options.maxSteps ?? 30;
  const title = options.title ?? doc.meta.title;
  const steps: TourStep[] = [];
  steps.push({ text: clean(`${title}. ${doc.narration?.summary ?? ""}`) });

  const said = new Set<string>();
  const landmarkBySay = new Map(doc.landmarks.filter((l) => l.say).map((l) => [clean(l.say!).toLowerCase(), l]));
  for (const line of doc.narration?.tour ?? []) {
    const text = clean(line);
    if (!text) continue;
    const lm = landmarkBySay.get(text.toLowerCase());
    if (lm) said.add(lm.id);
    steps.push(lm ? { text, at: [lm.at[0], lm.at[1]] } : { text });
  }
  for (const lm of doc.landmarks) {
    if (said.has(lm.id)) continue;
    steps.push({ text: clean(lm.say ?? `${lm.kind} at ${speakPlace(lm.at, doc.space)}`), at: [lm.at[0], lm.at[1]] });
  }

  const end = { text: "End of the tour. You can now explore it yourself with the arrow keys." };
  return [...steps.slice(0, max - 1), end];
}
