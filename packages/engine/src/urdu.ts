/**
 * Urdu speech (ADR-039). Pure and deterministic: no model, no network, so it also works offline.
 *
 * The engine builds its spoken text in English from fixed templates ("Vertex at 2, minus 1",
 * "Trace mode: ..."). `toUrdu` rewrites those templates into Urdu script, then swaps the math
 * words it knows (equals, minus, squared, root, vertex). Digits stay digits: Urdu voices read
 * them as Urdu numbers. Words it does not know, such as a diagram title or a label written by a
 * teacher, stay in English, which is how STEM is taught in most Pakistani schools anyway.
 */

import { ARABIC, FRENCH, HINDI, SPANISH, type LanguagePack, type SpeechLanguage } from "./langpacks";
import { ASSISTANT_HELP_URDU, urduReply } from "./urdureplies";

export type { LanguagePack, SpeechLanguage } from "./langpacks";

export const SPEECH_LANGUAGES: readonly { id: SpeechLanguage; label: string; name: string; bcp47: string; native: string }[] = [
  { id: "en", label: "English", name: "English", bcp47: "en-US", native: "English" },
  { id: "ur", label: "Urdu (اردو)", name: "Urdu", bcp47: "ur-PK", native: "اردو" },
  { id: "hi", label: "Hindi (हिन्दी)", name: "Hindi", bcp47: "hi-IN", native: "हिन्दी" },
  { id: "ar", label: "Arabic (العربية)", name: "Arabic", bcp47: "ar-SA", native: "العربية" },
  { id: "es", label: "Spanish (español)", name: "Spanish", bcp47: "es-ES", native: "español" },
  { id: "fr", label: "French (français)", name: "French", bcp47: "fr-FR", native: "français" },
];
/** Where the browser keeps the chosen speech language (read by `SpeechBridge`). */
export const SPEECH_LANGUAGE_KEY = "unseen.speechLanguage";

export const isSpeechLanguage = (v: unknown): v is SpeechLanguage => SPEECH_LANGUAGES.some((l) => l.id === v);

export const URDU: LanguagePack = {
  s: {
    root: (a) => `جذر، x برابر ${a}`,
    vertex: (a, b) => `راس، ${a}، ${b} پر`,
    peak: (a, b) => `چوٹی، ${a}، ${b} پر`,
    lowest: (a, b) => `سب سے نچلا نقطہ، ${a}، ${b} پر`,
    crossesY: (a) => `y محور کو ${a} پر کاٹتا ہے`,
    meets: (p, q, a, b) => `${p} اور ${q} ${a}، ${b} پر ملتے ہیں`,
    onAt: (l, a, b) => `${l} پر، x ${a}، y ${b}`,
    onUndefined: (l, a) => `${l} پر، x ${a}، یہاں یہ متعین نہیں`,
    at: (a, b) => `x ${a}، y ${b}`,
    atRel: (a, b, rel, l) => `x ${a}، y ${b}، ${l} ${{ on: "پر", near: "کے قریب", "far from": "سے دور" }[rel]}`,
    nowTracing: (l) => `اب ${l} پر چل رہے ہیں`,
    oneCurve: "یہاں صرف ایک منحنی ہے۔",
    noLandmarks: "یہاں کوئی اہم نقطہ نہیں۔",
    trace: "ٹریس موڈ: بائیں اور دائیں منحنی کے ساتھ چلتے ہیں۔",
    free: "آزاد موڈ: تیر ہر سمت میں چلتے ہیں۔",
    walk: "واک موڈ: بائیں اور دائیں راستہ چنتے ہیں، نیچے اس پر چلتا ہے، اوپر واپس جاتا ہے۔",
    traceNeedsCurve: "ٹریس موڈ کے لیے منحنی چاہیے۔ اس خاکے میں کوئی نہیں۔",
    slower: "آہستہ بول رہا ہوں۔",
    faster: "تیز بول رہا ہوں۔",
    normal: "عام رفتار۔",
    speaking: "اب میں اردو بولوں گا۔",
    already: "یہ پہلے سے یہی ہے۔",
    range: (a, b, c, d) => `x ${a} سے ${b} تک، y ${c} سے ${d} تک۔`,
    landmarks: (n) => `${n} اہم نقطے۔ ان پر جانے کے لیے L دبائیں۔`,
  },
  minus: "منفی",
  phrases: [
    ["divided by", "تقسیم"],
    ["to the power of", "کی طاقت"],
    ["square root of", "کا جذر المربع"],
    ["is greater than", "سے بڑا ہے"],
    ["is less than", "سے چھوٹا ہے"],
    ["y axis", "y محور"],
    ["x axis", "x محور"],
  ],
  words: {
    equals: "برابر", plus: "جمع", minus: "منفی", negative: "منفی", times: "ضرب", squared: "مربع", cubed: "مکعب", root: "جذر", roots: "جذر",
    vertex: "راس", peak: "چوٹی", curve: "منحنی", curves: "منحنیاں", point: "نقطہ", points: "نقطے", line: "لکیر", lines: "لکیریں", circle: "دائرہ",
    parabola: "شلجم نما", triangle: "مثلث", angle: "زاویہ", degrees: "درجے", slope: "ڈھلوان", equation: "مساوات", diagram: "خاکہ", and: "اور", or: "یا", zero: "صفر",
  },
  script: /[\u0600-\u06FF]/,
  stop: "۔",
  comma: "،",
  replies: urduReply,
};

export const LANGUAGE_PACKS: Record<Exclude<SpeechLanguage, "en">, LanguagePack> = { ur: URDU, hi: HINDI, ar: ARABIC, es: SPANISH, fr: FRENCH };

const N = String.raw`((?:minus )?-?\d+(?:\.\d+)?)`;
const WALK = "Walk mode: left and right choose a way on, down follows it, up goes back.";

/** The engine's sentences, tried in order against the whole text. */
function sentences(p: LanguagePack): [RegExp, (...g: string[]) => string][] {
  const num = (x: string) => x.replace(/^minus /, `${p.minus} `).replace(/^-(?=\d)/, `${p.minus} `);
  return [
    [new RegExp(`^Root at x equals ${N}$`), (a) => p.s.root(num(a))],
    [new RegExp(`^Vertex at ${N}, ${N}$`), (a, b) => p.s.vertex(num(a), num(b))],
    [new RegExp(`^Peak at ${N}, ${N}$`), (a, b) => p.s.peak(num(a), num(b))],
    [new RegExp(`^Lowest point at ${N}, ${N}$`), (a, b) => p.s.lowest(num(a), num(b))],
    [new RegExp(`^Crosses the y axis at ${N}$`), (a) => p.s.crossesY(num(a))],
    [new RegExp(`^(.+) meets (.+) at ${N}, ${N}$`), (x, y, a, b) => p.s.meets(x, y, num(a), num(b))],
    [new RegExp(`^On (.+) at x ${N}, y ${N}$`), (l, a, b) => p.s.onAt(l, num(a), num(b))],
    [new RegExp(`^On (.+) at x ${N}, where it is undefined$`), (l, a) => p.s.onUndefined(l, num(a))],
    [new RegExp(`^At x ${N}, y ${N}$`), (a, b) => p.s.at(num(a), num(b))],
    [new RegExp(`^At x ${N}, y ${N}, (on|near|far from) (.+)$`), (a, b, c, l) => p.s.atRel(num(a), num(b), c as "on", l)],
    [/^Now tracing (.+)$/, (l) => p.s.nowTracing(l)],
    [/^There is only one curve here\.$/, () => p.s.oneCurve],
    [/^No landmarks here\.$/, () => p.s.noLandmarks],
    [/^Trace mode: left and right follow the curve\.$/, () => p.s.trace],
    [/^Free mode: arrows move in every direction\.$/, () => p.s.free],
    [/^Trace mode needs a curve\. This diagram has none\.$/, () => p.s.traceNeedsCurve],
    [/^Speaking slower\.$/, () => p.s.slower],
    [/^Speaking faster\.$/, () => p.s.faster],
    [/^Back to normal speed\.$/, () => p.s.normal],
    [/^Speaking (Urdu|Hindi|Arabic|Spanish|French)\.$/, () => p.s.speaking],
    [/^That is already the setting\.$/, () => p.s.already],
  ];
}

/** Kept here, not imported, so urdu.ts does not depend on the assistant module; a test checks it matches. */
export const ASSISTANT_HELP_EN =
  "I am your Unseen assistant. Just tell me what you want. For example: read this photo for me, find a circuit diagram, teach me hyperbolas, what is the highest point, plot y equals x squared, draw a triangle with sides 3, 4 and 5, next point, where am I, what homework do I have, speak slower, lower the pitch, continue where I left off, or join a class.";

const ENGLISH_GRAMMAR = /\b(a|an|the|that|this|with|its|is|are|was|has|have|of|it|in|to|for|from|which|when)\b/i;
const cache = new Map<LanguagePack, [RegExp, (...g: string[]) => string][]>();

/** Rewrite the engine's English speech into a language. English, and text already in that script, come back unchanged. */
export function translateSpeech(text: string, language: SpeechLanguage): string {
  if (language === "en") return text;
  const p = LANGUAGE_PACKS[language];
  const t = text.trim();
  if (!t || p.script?.test(t)) return text;
  // The assistant's and voice control's own replies: used when every sentence is a known one.
  if (p.replies) {
    if (p === URDU && t === ASSISTANT_HELP_EN) return ASSISTANT_HELP_URDU;
    const parts = t.split(/(?<=[.?!])\s+/).map((x) => p.replies!(x));
    if (parts.every((x) => x !== null)) return parts.join(" ");
  }
  if (!cache.has(p)) cache.set(p, sentences(p));
  for (const [re, f] of cache.get(p)!) {
    const m = re.exec(t);
    if (m) return f(...m.slice(1));
  }
  const num = (x: string) => x.replace(/^minus /, `${p.minus} `).replace(/^-(?=\d)/, `${p.minus} `);
  let out = t.replace(WALK, p.s.walk);
  out = out.replace(new RegExp(`x runs from ${N} to ${N}, y from ${N} to ${N}\\.`, "g"), (_, a, b, c, d) => p.s.range(num(a), num(b), num(c), num(d)));
  out = out.replace(/(\d+) landmarks\. Press L to visit them\./g, (_, n) => p.s.landmarks(n));
  for (const [en, local] of p.phrases) out = out.replace(new RegExp(`\\b${en}\\b`, "g"), local);
  // Swap math words only in sentences that are pure math ("y equals x squared"). A real English
  // sentence ("A parabola that opens upward") stays whole: half translated speech is harder to follow.
  out = out
    .split(/(?<=[.?!])\s+/)
    .map((sentence) => (ENGLISH_GRAMMAR.test(sentence) ? sentence : sentence.replace(/\b[A-Za-z]+\b/g, (w) => p.words[w.toLowerCase()] ?? w)))
    .join(" ");
  // The language's full stop and comma, but never inside a number such as 2.5.
  return out.replace(/\.(?!\d)/g, p.stop).replace(/,(?!\d)/g, p.comma);
}

/** Rewrite the engine's English speech into Urdu (ADR-039). */
export const toUrdu = (text: string) => translateSpeech(text, "ur");

/** The language chosen in this browser (English when nothing is saved or storage is blocked). */
export function preferredSpeechLanguage(): SpeechLanguage {
  try {
    const v = typeof localStorage !== "undefined" ? localStorage.getItem(SPEECH_LANGUAGE_KEY) : null;
    return isSpeechLanguage(v) ? v : "en";
  } catch {
    return "en";
  }
}

/** An installed voice for a language, if the browser has one. */
export function speechVoice(language: SpeechLanguage): SpeechSynthesisVoice | null {
  if (typeof speechSynthesis === "undefined") return null;
  return speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().replace("_", "-").startsWith(language)) ?? null;
}

/** An installed Urdu voice, if the browser has one (Edge and Android usually do; many desktops do not). */
export const urduVoice = () => speechVoice("ur");

/**
 * Text, language and voice for one utterance in the chosen language. When the device has no voice
 * for it, the browser voice keeps English (an English voice cannot read Urdu, Hindi or Arabic
 * script, and reads Spanish and French badly), while screen readers still get the translated text
 * through the live regions, marked with its language.
 */
export function speechFor(
  text: string,
  language: SpeechLanguage = preferredSpeechLanguage(),
): { text: string; lang: string; voice: SpeechSynthesisVoice | null; spokenText: string; code: SpeechLanguage } {
  if (language === "en") return { text, lang: "en-US", voice: null, spokenText: text, code: "en" };
  const local = translateSpeech(text, language);
  if (local === text) return { text, lang: "en-US", voice: null, spokenText: text, code: "en" };
  const voice = speechVoice(language);
  return voice ? { text: local, lang: voice.lang, voice, spokenText: local, code: language } : { text: local, lang: "en-US", voice: null, spokenText: text, code: language };
}
