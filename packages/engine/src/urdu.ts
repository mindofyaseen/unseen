/**
 * Urdu speech (ADR-039). Pure and deterministic: no model, no network, so it also works offline.
 *
 * The engine builds its spoken text in English from fixed templates ("Vertex at 2, minus 1",
 * "Trace mode: ..."). `toUrdu` rewrites those templates into Urdu script, then swaps the math
 * words it knows (equals, minus, squared, root, vertex). Digits stay digits: Urdu voices read
 * them as Urdu numbers. Words it does not know, such as a diagram title or a label written by a
 * teacher, stay in English, which is how STEM is taught in most Pakistani schools anyway.
 */

export type SpeechLanguage = "en" | "ur";
export const SPEECH_LANGUAGES: readonly { id: SpeechLanguage; label: string; bcp47: string }[] = [
  { id: "en", label: "English", bcp47: "en-US" },
  { id: "ur", label: "Urdu (اردو)", bcp47: "ur-PK" },
];
/** Where the browser keeps the chosen speech language (read by `SpeechBridge`). */
export const SPEECH_LANGUAGE_KEY = "unseen.speechLanguage";

const N = String.raw`((?:minus )?-?\d+(?:\.\d+)?)`;
const num = (s: string) => s.replace(/^minus /, "منفی ").replace(/^-(?=\d)/, "منفی ");

/** Whole sentences and templates, tried in order. `$n` groups are numbers or labels. */
const TEMPLATES: [RegExp, (...g: string[]) => string][] = [
  [new RegExp(`^Root at x equals ${N}$`), (a) => `جذر، x برابر ${num(a)}`],
  [new RegExp(`^Vertex at ${N}, ${N}$`), (a, b) => `راس، ${num(a)}، ${num(b)} پر`],
  [new RegExp(`^Peak at ${N}, ${N}$`), (a, b) => `چوٹی، ${num(a)}، ${num(b)} پر`],
  [new RegExp(`^Lowest point at ${N}, ${N}$`), (a, b) => `سب سے نچلا نقطہ، ${num(a)}، ${num(b)} پر`],
  [new RegExp(`^Crosses the y axis at ${N}$`), (a) => `y محور کو ${num(a)} پر کاٹتا ہے`],
  [new RegExp(`^(.+) meets (.+) at ${N}, ${N}$`), (p, q, a, b) => `${p} اور ${q} ${num(a)}، ${num(b)} پر ملتے ہیں`],
  [new RegExp(`^On (.+) at x ${N}, y ${N}$`), (l, a, b) => `${l} پر، x ${num(a)}، y ${num(b)}`],
  [new RegExp(`^On (.+) at x ${N}, where it is undefined$`), (l, a) => `${l} پر، x ${num(a)}، یہاں یہ متعین نہیں`],
  [new RegExp(`^At x ${N}, y ${N}$`), (a, b) => `x ${num(a)}، y ${num(b)}`],
  [new RegExp(`^At x ${N}, y ${N}, (on|near|far from) (.+)$`), (a, b, c, l) => `x ${num(a)}، y ${num(b)}، ${l} ${{ on: "پر", near: "کے قریب", "far from": "سے دور" }[c as "on"]}`],
  [/^Now tracing (.+)$/, (l) => `اب ${l} پر چل رہے ہیں`],
  [/^There is only one curve here\.$/, () => "یہاں صرف ایک منحنی ہے۔"],
  [/^No landmarks here\.$/, () => "یہاں کوئی اہم نقطہ نہیں۔"],
  [/^Trace mode: left and right follow the curve\.$/, () => "ٹریس موڈ: بائیں اور دائیں منحنی کے ساتھ چلتے ہیں۔"],
  [/^Free mode: arrows move in every direction\.$/, () => "آزاد موڈ: تیر ہر سمت میں چلتے ہیں۔"],
  [/^Trace mode needs a curve\. This diagram has none\.$/, () => "ٹریس موڈ کے لیے منحنی چاہیے۔ اس خاکے میں کوئی نہیں۔"],
  [/^Speaking slower\.$/, () => "آہستہ بول رہا ہوں۔"],
  [/^Speaking faster\.$/, () => "تیز بول رہا ہوں۔"],
  [/^Back to normal speed\.$/, () => "عام رفتار۔"],
  [/^Speaking Urdu\.$/, () => "اب میں اردو بولوں گا۔"],
  [/^That is already the setting\.$/, () => "یہ پہلے سے یہی ہے۔"],
];

/** Sentence pieces inside longer text (the describe text and lesson steps). */
const PHRASES: [RegExp, string][] = [
  [new RegExp(`x runs from ${N} to ${N}, y from ${N} to ${N}\\.`, "g"), "x $1 سے $2 تک، y $3 سے $4 تک۔"],
  [/(\d+) landmarks\. Press L to visit them\./g, "$1 اہم نقطے۔ ان پر جانے کے لیے L دبائیں۔"],
  [/\bdivided by\b/g, "تقسیم"],
  [/\bto the power of\b/g, "کی طاقت"],
  [/\bsquare root of\b/g, "کا جذر المربع"],
  [/\bis greater than\b/g, "سے بڑا ہے"],
  [/\bis less than\b/g, "سے چھوٹا ہے"],
  [/\by axis\b/g, "y محور"],
  [/\bx axis\b/g, "x محور"],
];

const WORDS: Record<string, string> = {
  equals: "برابر",
  plus: "جمع",
  minus: "منفی",
  negative: "منفی",
  times: "ضرب",
  squared: "مربع",
  cubed: "مکعب",
  root: "جذر",
  roots: "جذر",
  vertex: "راس",
  peak: "چوٹی",
  curve: "منحنی",
  curves: "منحنیاں",
  point: "نقطہ",
  points: "نقطے",
  line: "لکیر",
  lines: "لکیریں",
  circle: "دائرہ",
  parabola: "شلجم نما",
  triangle: "مثلث",
  angle: "زاویہ",
  degrees: "درجے",
  slope: "ڈھلوان",
  equation: "مساوات",
  diagram: "خاکہ",
  and: "اور",
  or: "یا",
  zero: "صفر",
};

const ENGLISH_GRAMMAR = /\b(a|an|the|that|this|with|its|is|are|was|has|have|of|it|in|to|for|from|which|when)\b/i;

/** Rewrite the engine's English speech into Urdu. Text that is already Urdu is returned unchanged. */
export function toUrdu(text: string): string {
  const t = text.trim();
  if (!t || /[؀-ۿ]/.test(t)) return text;
  for (const [re, f] of TEMPLATES) {
    const m = re.exec(t);
    if (m) return f(...m.slice(1));
  }
  let out = t;
  for (const [re, to] of PHRASES) out = out.replace(re, to);
  // Swap math words only in sentences that are pure math ("y equals x squared"). A real English
  // sentence ("A parabola that opens upward") stays whole: half translated speech is harder to follow.
  out = out
    .split(/(?<=[.?!])\s+/)
    .map((sentence) => (ENGLISH_GRAMMAR.test(sentence) ? sentence : sentence.replace(/\b[A-Za-z]+\b/g, (w) => WORDS[w.toLowerCase()] ?? w)))
    .join(" ");
  // Urdu full stop and comma, but never inside a number such as 2.5.
  return out.replace(/\.(?!\d)/g, "۔").replace(/,(?!\d)/g, "،");
}

/** The language chosen in this browser (English when nothing is saved or storage is blocked). */
export function preferredSpeechLanguage(): SpeechLanguage {
  try {
    return typeof localStorage !== "undefined" && localStorage.getItem(SPEECH_LANGUAGE_KEY) === "ur" ? "ur" : "en";
  } catch {
    return "en";
  }
}

/** An installed Urdu voice, if the browser has one (Edge and Android usually do; many desktops do not). */
export function urduVoice(): SpeechSynthesisVoice | null {
  if (typeof speechSynthesis === "undefined") return null;
  return speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith("ur")) ?? null;
}

/**
 * Text, language and voice for one utterance in the chosen language. When Urdu is chosen but the
 * device has no Urdu voice, the browser voice keeps English (an English voice cannot read Urdu
 * script), while screen readers still get the Urdu text through the live regions.
 */
export function speechFor(text: string, language: SpeechLanguage = preferredSpeechLanguage()): { text: string; lang: string; voice: SpeechSynthesisVoice | null; spokenText: string } {
  if (language !== "ur") return { text, lang: "en-US", voice: null, spokenText: text };
  const urdu = toUrdu(text);
  const voice = urduVoice();
  return voice ? { text: urdu, lang: voice.lang, voice, spokenText: urdu } : { text: urdu, lang: "en-US", voice: null, spokenText: text };
}
