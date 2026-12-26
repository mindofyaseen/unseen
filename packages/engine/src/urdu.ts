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
    oneLandmark: "1 اہم نقطہ۔ اس پر جانے کے لیے L دبائیں۔",
    passed: (n) => `${n} اہم نقطوں سے گزرے`,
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

type Template = [RegExp, (...g: string[]) => string];
/** A pack made ready once: its sentences without their full stop, those that belong together in pairs, and its math words. */
interface Ready {
  sentences: Template[];
  pairs: Template[];
  phrases: Template[];
}

function prepare(language: Exclude<SpeechLanguage, "en">): Ready {
  const p = LANGUAGE_PACKS[language];
  const { name } = SPEECH_LANGUAGES.find((l) => l.id === language)!;
  const num = (x: string) => x.replace(/^minus /, `${p.minus} `).replace(/^-(?=\d)/, `${p.minus} `);
  return {
    pairs: [
      [/^Trace mode needs a curve\. This diagram has none\.$/, () => p.s.traceNeedsCurve],
      [/^(\d+) key points\. Press L to visit them\.$/, (n) => p.s.landmarks(n)],
      [/^1 key point\. Press L to visit it\.$/, () => p.s.oneLandmark],
    ],
    sentences: [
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
      [new RegExp(`^x runs from ${N} to ${N}, y from ${N} to ${N}$`), (a, b, c, d) => p.s.range(num(a), num(b), num(c), num(d))],
      [/^Now tracing (.+)$/, (l) => p.s.nowTracing(l)],
      [/^Passed (\d+) key points?$/, (n) => p.s.passed(n)],
      [/^There is only one curve here$/, () => p.s.oneCurve],
      [/^No key points here$/, () => p.s.noLandmarks],
      [/^Trace mode: left and right follow the curve$/, () => p.s.trace],
      [/^Free mode: arrows move in every direction$/, () => p.s.free],
      [/^Walk mode: left and right choose a way on, down follows it, up goes back$/, () => p.s.walk],
      [/^Speaking slower$/, () => p.s.slower],
      [/^Speaking faster$/, () => p.s.faster],
      [/^Back to normal speed$/, () => p.s.normal],
      [new RegExp(`^Speaking ${name}$`), () => p.s.speaking],
      [/^That is already the setting$/, () => p.s.already],
    ],
    phrases: p.phrases.map(([en, local]) => [new RegExp(`\\b${en}\\b`, "g"), () => local]),
  };
}

/** Kept here, not imported, so urdu.ts does not depend on the assistant module; a test checks it matches. */
export const ASSISTANT_HELP_EN =
  "I am your Unseen assistant. Just tell me what you want. For example: read this photo for me, find a circuit diagram, teach me hyperbolas, what is the highest point, plot y equals x squared, draw a triangle with sides 3, 4 and 5, next point, where am I, what homework do I have, speak slower, lower the pitch, continue where I left off, or join a class.";

const ENGLISH_GRAMMAR = /\b(a|an|the|that|this|with|its|is|are|was|has|have|of|it|in|to|for|from|which|when)\b/i;
const ready = new Map<SpeechLanguage, Ready>();

function fill(templates: readonly Template[], text: string): string | null {
  for (const [re, f] of templates) {
    const m = re.exec(text);
    if (m) return f(...m.slice(1));
  }
  return null;
}

/**
 * One sentence in a language. A sentence of the engine's own becomes the pack's; in pure math ("y
 * equals x squared") the words are swapped. Any other English sentence stays whole, to its last
 * comma: half translated speech is harder to follow and would be read with the wrong voice.
 */
function translateSentence(sentence: string, p: LanguagePack, { sentences, phrases }: Ready): string {
  const local = fill(sentences, sentence.replace(/\.$/, ""));
  if (local !== null) return sentence.endsWith(".") && !/[.?!۔।]$/.test(local) ? local + p.stop : local;
  if (ENGLISH_GRAMMAR.test(sentence) || p.script?.test(sentence)) return sentence;
  const swapped = phrases
    .reduce((s, [re, f]) => s.replace(re, f), sentence)
    .replace(/\b[A-Za-z]+\b/g, (w) => (Object.hasOwn(p.words, w.toLowerCase()) ? p.words[w.toLowerCase()]! : w));
  // The language's full stop and comma, but never inside a number such as 2.5.
  return swapped === sentence ? sentence : swapped.replace(/\.(?!\d)/g, p.stop).replace(/,(?!\d)/g, p.comma);
}

/** Rewrite the engine's English speech into a language. English, and what no table knows, come back unchanged. */
export function translateSpeech(text: string, language: SpeechLanguage): string {
  if (language === "en") return text;
  const p = LANGUAGE_PACKS[language];
  const t = text.trim();
  if (p === URDU && t === ASSISTANT_HELP_EN) return ASSISTANT_HELP_URDU;
  const parts = t.split(/(?<=[.?!])\s+/);
  // The assistant's and voice control's own replies: used when every sentence is a known one.
  const replies = parts.map((x) => p.replies?.(x) ?? null);
  if (replies.every((x) => x !== null)) return replies.join(" ");
  if (!ready.has(language)) ready.set(language, prepare(language));
  const r = ready.get(language)!;
  const out: string[] = [];
  for (let i = 0; i < parts.length; i++) {
    const pair = i + 1 < parts.length ? fill(r.pairs, `${parts[i]} ${parts[i + 1]}`) : null;
    if (pair !== null) i++;
    out.push(pair ?? translateSentence(parts[i]!, p, r));
  }
  const local = out.join(" ");
  return local === parts.join(" ") ? text : local;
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
  const voice = speechVoice(language);
  if (local === text) {
    // Nothing to translate: already in the language (its script tells), or English that no table knows.
    if (!LANGUAGE_PACKS[language].script?.test(text)) return { text, lang: "en-US", voice: null, spokenText: text, code: "en" };
    return { text, lang: voice?.lang ?? SPEECH_LANGUAGES.find((l) => l.id === language)!.bcp47, voice, spokenText: text, code: language };
  }
  return voice ? { text: local, lang: voice.lang, voice, spokenText: local, code: language } : { text: local, lang: "en-US", voice: null, spokenText: text, code: language };
}
