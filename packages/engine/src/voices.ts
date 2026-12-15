import type { VoiceChange } from "./voicecommands";

/**
 * Voice catalog for natural narration with Amazon Polly (ADR-021).
 *
 * Organised by language, then voice, then style, so a new language is one more entry in LANGUAGES.
 * Facts checked against Polly in us-east-1 on 2026-12-08:
 * - Generative voices sound the most human. They accept SSML prosody rate and volume and breaks,
 *   but not pitch or speaking styles.
 * - Neural Matthew and Joanna also have real speaking styles (newsreader, conversational).
 * - Kajal, Arjun and Kiara also speak Hindi, the closest Polly gets to spoken Urdu (later work).
 * A style is therefore pacing (rate, volume, pauses) plus, for two voices, a true Polly style.
 */

export type VoiceEngine = "generative" | "neural";
export type Gender = "female" | "male";

export interface VoiceEntry {
  /** Polly VoiceId. */
  id: string;
  gender: Gender;
  age: "adult" | "young";
  /** BCP 47 accent, for example "en-GB". */
  accent: string;
  accentLabel: string;
  engines: VoiceEngine[];
  /** One short line to help a listener choose. */
  description: string;
  /** Other languages this voice speaks (Polly AdditionalLanguageCodes). */
  alsoSpeaks?: string[];
}

export type StyleId = "natural" | "calm" | "warm" | "energetic" | "storyteller" | "teacher" | "newsreader" | "conversational";

export interface VoiceStyle {
  id: StyleId;
  label: string;
  description: string;
  /** Speaking rate in percent of normal. */
  rate: number;
  volume: "soft" | "medium" | "loud";
  /** Extra pause after each sentence, in milliseconds. */
  pauseMs: number;
  /** A Polly speaking style; only some neural voices have it. */
  domain?: "news" | "conversational";
  /** Voices that can use this style; all when missing. */
  onlyVoices?: string[];
}

export interface LanguageEntry {
  code: string;
  label: string;
  /** Sentence used to preview a voice. Fixed text: the server never speaks caller text. */
  sample: string;
  voices: VoiceEntry[];
}

const GEN: VoiceEngine[] = ["generative", "neural"];
const GEN_ONLY: VoiceEngine[] = ["generative"];
const NEURAL: VoiceEngine[] = ["neural"];

export const LANGUAGES: LanguageEntry[] = [
  {
    code: "en",
    label: "English",
    sample: "Hello, I will be your guide. As the curve climbs, the sound rises with it, and a soft bell marks each key point.",
    voices: [
      { id: "Ruth", gender: "female", age: "adult", accent: "en-US", accentLabel: "American", engines: GEN, description: "Warm and clear, good for long lessons" },
      { id: "Danielle", gender: "female", age: "adult", accent: "en-US", accentLabel: "American", engines: GEN, description: "Bright and friendly" },
      { id: "Joanna", gender: "female", age: "adult", accent: "en-US", accentLabel: "American", engines: GEN, description: "Even and professional, also a newsreader" },
      { id: "Salli", gender: "female", age: "adult", accent: "en-US", accentLabel: "American", engines: GEN, description: "Gentle and calm" },
      { id: "Tiffany", gender: "female", age: "adult", accent: "en-US", accentLabel: "American", engines: GEN_ONLY, description: "Lively and upbeat" },
      { id: "Matthew", gender: "male", age: "adult", accent: "en-US", accentLabel: "American", engines: GEN, description: "Steady and reassuring, also a newsreader" },
      { id: "Stephen", gender: "male", age: "adult", accent: "en-US", accentLabel: "American", engines: GEN, description: "Relaxed and natural" },
      { id: "Kenneth", gender: "male", age: "adult", accent: "en-US", accentLabel: "American", engines: GEN_ONLY, description: "Deep and calm" },
      { id: "Nate", gender: "male", age: "adult", accent: "en-US", accentLabel: "American", engines: GEN_ONLY, description: "Young adult, energetic" },
      { id: "Ivy", gender: "female", age: "young", accent: "en-US", accentLabel: "American", engines: NEURAL, description: "A child's voice" },
      { id: "Kevin", gender: "male", age: "young", accent: "en-US", accentLabel: "American", engines: NEURAL, description: "A child's voice" },
      { id: "Amy", gender: "female", age: "adult", accent: "en-GB", accentLabel: "British", engines: GEN, description: "Crisp and clear" },
      { id: "Brian", gender: "male", age: "adult", accent: "en-GB", accentLabel: "British", engines: GEN, description: "Measured and warm" },
      { id: "Kajal", gender: "female", age: "adult", accent: "en-IN", accentLabel: "Indian", engines: GEN, description: "Familiar accent for South Asia", alsoSpeaks: ["hi-IN"] },
      { id: "Kiara", gender: "female", age: "adult", accent: "en-IN", accentLabel: "Indian", engines: GEN_ONLY, description: "Soft, South Asian accent", alsoSpeaks: ["hi-IN"] },
      { id: "Arjun", gender: "male", age: "adult", accent: "en-IN", accentLabel: "Indian", engines: GEN_ONLY, description: "Friendly, South Asian accent", alsoSpeaks: ["hi-IN"] },
      { id: "Olivia", gender: "female", age: "adult", accent: "en-AU", accentLabel: "Australian", engines: GEN, description: "Open and cheerful" },
      { id: "Curtis", gender: "male", age: "adult", accent: "en-AU", accentLabel: "Australian", engines: GEN_ONLY, description: "Easy going" },
      { id: "Niamh", gender: "female", age: "adult", accent: "en-IE", accentLabel: "Irish", engines: GEN, description: "Lilting and kind" },
      { id: "Aria", gender: "female", age: "adult", accent: "en-NZ", accentLabel: "New Zealand", engines: GEN, description: "Light and clear" },
      { id: "Ayanda", gender: "female", age: "adult", accent: "en-ZA", accentLabel: "South African", engines: GEN, description: "Rich and warm" },
      { id: "Jasmine", gender: "female", age: "adult", accent: "en-SG", accentLabel: "Singaporean", engines: GEN, description: "Bright and precise" },
    ],
  },
];

export const STYLES: VoiceStyle[] = [
  { id: "natural", label: "Natural", description: "The voice as it is", rate: 100, volume: "medium", pauseMs: 0 },
  { id: "calm", label: "Calm", description: "Slower and softer, with room to think", rate: 88, volume: "soft", pauseMs: 450 },
  { id: "warm", label: "Warm", description: "Unhurried and friendly", rate: 95, volume: "medium", pauseMs: 250 },
  { id: "energetic", label: "Energetic", description: "Quicker and louder", rate: 110, volume: "loud", pauseMs: 0 },
  { id: "storyteller", label: "Storyteller", description: "Slow, with long pauses between sentences", rate: 92, volume: "medium", pauseMs: 650 },
  { id: "teacher", label: "Clear teacher", description: "Steady pace, a pause after each idea", rate: 94, volume: "loud", pauseMs: 400 },
  { id: "newsreader", label: "Newsreader", description: "A real Polly news style", rate: 100, volume: "medium", pauseMs: 0, domain: "news", onlyVoices: ["Matthew", "Joanna"] },
  { id: "conversational", label: "Conversational", description: "A real Polly chatty style", rate: 100, volume: "medium", pauseMs: 0, domain: "conversational", onlyVoices: ["Matthew", "Joanna"] },
];

/** The user's speed setting, multiplied with the style's rate. */
export const SPEEDS = [0.8, 0.9, 1, 1.15, 1.3] as const;

export interface VoiceChoice {
  language: string;
  voice: string;
  style: StyleId;
  speed: number;
}

export const DEFAULT_VOICE: VoiceChoice = { language: "en", voice: "Ruth", style: "natural", speed: 1 };

export function findVoice(id: string): VoiceEntry | undefined {
  for (const l of LANGUAGES) {
    const v = l.voices.find((x) => x.id === id);
    if (v) return v;
  }
  return undefined;
}

export function languageOf(voiceId: string): LanguageEntry | undefined {
  return LANGUAGES.find((l) => l.voices.some((v) => v.id === voiceId));
}

export function stylesFor(voiceId: string): VoiceStyle[] {
  return STYLES.filter((s) => !s.onlyVoices || s.onlyVoices.includes(voiceId));
}

export interface ResolvedVoice {
  voice: VoiceEntry;
  style: VoiceStyle;
  engine: VoiceEngine;
  /** Final speaking rate in percent, clamped to what Polly accepts comfortably. */
  rate: number;
}

/** Turn a possibly stale or tampered choice into a valid voice, style, engine and rate. */
export function resolveVoice(choice: Partial<VoiceChoice>): ResolvedVoice {
  const voice = findVoice(choice.voice ?? "") ?? findVoice(DEFAULT_VOICE.voice)!;
  const allowed = stylesFor(voice.id);
  const style = allowed.find((s) => s.id === choice.style) ?? STYLES[0]!;
  // A Polly speaking style needs the neural engine; everything else prefers generative.
  const engine: VoiceEngine = style.domain ? "neural" : voice.engines.includes("generative") ? "generative" : "neural";
  const speed = SPEEDS.reduce((best, s) => (Math.abs(s - (choice.speed ?? 1)) < Math.abs(best - (choice.speed ?? 1)) ? s : best), 1 as number);
  const rate = Math.round(Math.min(140, Math.max(60, style.rate * speed)));
  return { voice, style, engine, rate };
}

const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");

/** SSML for plain text with a resolved voice: pacing, volume, sentence pauses and an optional Polly style. */
export function ssmlFor(text: string, r: ResolvedVoice): string {
  let body = xml(text.trim());
  if (r.style.pauseMs > 0) body = body.replace(/([.!?])\s+(?=\S)/g, `$1 <break time="${r.style.pauseMs}ms"/> `);
  body = `<prosody rate="${r.rate}%" volume="${r.style.volume}">${body}</prosody>`;
  if (r.style.domain) body = `<amazon:domain name="${r.style.domain}">${body}</amazon:domain>`;
  return `<speak>${body}</speak>`;
}

const LANGUAGE_CHANGES = { english: "en", urdu: "ur", hindi: "hi", arabic: "ar", spanish: "es", french: "fr" } as const;

/** The speech language a voice change asks for ("speak Hindi"), or null for a speed or gender change. */
export function languageOfChange(change: VoiceChange): "en" | "ur" | "hi" | "ar" | "es" | "fr" | null {
  return (LANGUAGE_CHANGES as Record<string, "en" | "ur" | "hi" | "ar" | "es" | "fr">)[change] ?? null;
}
const isLanguageChange = (change: VoiceChange) => languageOfChange(change) !== null;

/**
 * Apply a spoken voice change ("speak slower", "use a male voice") to the listener's choice.
 * Speed moves one step through SPEEDS. A new gender keeps the language and, when it can, the accent;
 * the style is kept when the new voice supports it. Returns the same choice when nothing fits.
 */
export function applyVoiceChange(choice: VoiceChoice, change: VoiceChange): VoiceChoice {
  // The speech language is kept apart from the Polly voice (ADR-039); the app applies it.
  if (isLanguageChange(change)) return choice;
  const r = resolveVoice(choice);
  if (change === "slower" || change === "faster" || change === "normalSpeed") {
    const i = SPEEDS.indexOf(SPEEDS.find((s) => s === resolvedSpeed(choice.speed)) ?? 1);
    const next = change === "normalSpeed" ? 1 : SPEEDS[Math.min(SPEEDS.length - 1, Math.max(0, i + (change === "faster" ? 1 : -1)))]!;
    return { ...choice, speed: next };
  }
  if (r.voice.gender === change) return choice;
  const language = languageOf(r.voice.id);
  const options = (language?.voices ?? []).filter((v) => v.gender === change && v.age === "adult");
  const pick = options.find((v) => v.accent === r.voice.accent) ?? options[0];
  if (!pick) return choice;
  const style = stylesFor(pick.id).some((s) => s.id === r.style.id) ? r.style.id : "natural";
  return { ...choice, voice: pick.id, style };
}

const resolvedSpeed = (speed: number | undefined) =>
  SPEEDS.reduce((best, s) => (Math.abs(s - (speed ?? 1)) < Math.abs(best - (speed ?? 1)) ? s : best), 1 as number);
