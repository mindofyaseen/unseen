import { normalizePhrase, parseVoiceCommand, type VoiceAction, type VoiceOptions } from "@unseen/engine";
import type { V2Action } from "../keys/keymap";

/**
 * The two tier co-pilot (Unseen 2.0, item 2.2). Tier 1 runs in the browser with no network and no
 * model: the Unseen 2.0 phrases below, then the app's whole voice grammar. Only what neither knows
 * goes to tier 2, the grounded tutor (`POST /api/tutor`), which answers from the checked diagram.
 * So "next key point" or "layer two" is instant and private, and works offline.
 */
export type Routed =
  | { tier: 1; kind: "v2"; action: V2Action }
  | { tier: 1; kind: "voice"; action: VoiceAction }
  | { tier: 2; kind: "ask"; question: string }
  | { tier: 0; kind: "empty" };

const V2_PHRASES: [RegExp, V2Action][] = [
  [/^(overview|give me (an|the) overview|what is this( graph| diagram)?|gist)$/, { kind: "overview" }],
  [/^(layer|level) (1|one)$|^(shape|just the shape|only the shape)$/, { kind: "layer", layer: 1 }],
  [/^(layer|level) (2|two)$|^(landmarks|key points layer)$/, { kind: "layer", layer: 2 }],
  [/^(layer|level) (3|three)$|^(everything|labels|grid|all detail)$/, { kind: "layer", layer: 3 }],
  [/^(sweep|play (the )?(curve|line|graph)|play it)$/, { kind: "sweep" }],
  [/^(next )?(extreme|maximum|minimum|peak|highest point|lowest point|max|min)$/, { kind: "extreme", back: false }],
  [/^(previous|last) (extreme|maximum|minimum|peak)$/, { kind: "extreme", back: true }],
  [/^(next )?(intersection|crossing|where (do )?they meet)$/, { kind: "intersection", back: false }],
  [/^(previous|last) (intersection|crossing)$/, { kind: "intersection", back: true }],
  [/^(braille|braille (line|caption)|read (in )?braille)$/, { kind: "braille" }],
  [/^(ping|sonar|sonar ping|what is near( me)?|whats near( me)?)$/, { kind: "sonar" }],
  [/^(export|print|print it|3d print|emboss|download)$/, { kind: "export" }],
  [/^(switch language|change language|language)$/, { kind: "language" }],
  // Roman Urdu.
  [/^(khulasa|khulaasa|jaiza)$/, { kind: "overview" }],
  [/^(parat|tah) (1|ek)$/, { kind: "layer", layer: 1 }],
  [/^(parat|tah) (2|do)$/, { kind: "layer", layer: 2 }],
  [/^(parat|tah) (3|teen)$/, { kind: "layer", layer: 3 }],
  [/^(paas kya hai|qareeb kya hai)$/, { kind: "sonar" }],
];

/** Route one spoken or typed sentence. */
export function routeUtterance(raw: string, options: VoiceOptions = {}): Routed {
  const text = raw.trim();
  if (!text) return { tier: 0, kind: "empty" };
  const phrase = normalizePhrase(text);
  for (const [re, action] of V2_PHRASES) if (re.test(phrase)) return { tier: 1, kind: "v2", action };
  const voice = parseVoiceCommand(text, options);
  if (voice && voice.kind !== "askTutor") return { tier: 1, kind: "voice", action: voice };
  return { tier: 2, kind: "ask", question: (voice?.kind === "askTutor" ? voice.question : text).slice(0, 300) };
}
