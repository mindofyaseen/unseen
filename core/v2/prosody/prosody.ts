import { parseExpr, speakNumber, translateSpeech, type ExprNode } from "@unseen/engine";

/**
 * The math prosody compiler (Unseen 2.0, item 1.4). A formula becomes spoken parts with pauses
 * that show its structure, the way a teacher reads it aloud.
 *
 * Pauses use MathCAT's three presets (200, 400 and 800 ms; MathCAT source, checked 2026-12-28):
 *   short  200 ms between the terms of a sum
 *   medium 400 ms around a fraction, a power or a bracket
 *   long   800 ms between the two sides of an equation
 * Pitch: Polly's neural and generative voices reject prosody pitch, so the depth of a part (inside
 * a power, a fraction or a root) travels as a number that the browser plays as a soft Web Audio
 * tone beside the voice. SSML for Polly carries breaks and rate only.
 */
export const PAUSE = { short: 200, medium: 400, long: 800 } as const;

export interface ProsodyPart {
  text: string;
  /** Silence after this part, in ms. */
  pauseMs: number;
  /** How deep the part sits: 0 on the line, 1 inside a power or fraction, and so on. */
  depth: number;
}

const FUNCTION_WORDS: Record<string, string> = {
  sin: "sine of", cos: "cosine of", tan: "tangent of", asin: "inverse sine of", acos: "inverse cosine of", atan: "inverse tangent of",
  sinh: "hyperbolic sine of", cosh: "hyperbolic cosine of", tanh: "hyperbolic tangent of", sqrt: "the square root of", cbrt: "the cube root of",
  abs: "the absolute value of", exp: "e to the power of", ln: "the natural log of", log: "log of", log10: "log base 10 of", log2: "log base 2 of",
  floor: "the floor of", ceil: "the ceiling of", round: "round of", sign: "the sign of", min: "the minimum of", max: "the maximum of", pow: "power of",
};

const simple = (n: ExprNode): boolean => n.t === "num" || n.t === "var" || (n.t === "neg" && simple(n.a));

class Builder {
  readonly parts: ProsodyPart[] = [];
  say(text: string, depth: number) {
    this.parts.push({ text, pauseMs: 0, depth });
  }
  pause(ms: number) {
    const last = this.parts.at(-1);
    if (last) last.pauseMs = Math.max(last.pauseMs, ms);
  }
}

function walk(n: ExprNode, b: Builder, depth: number): void {
  switch (n.t) {
    case "num":
      b.say(n.name ?? speakNumber(n.v), depth);
      return;
    case "var":
      b.say(n.name, depth);
      return;
    case "neg":
      b.say("minus", depth);
      walk(n.a, b, depth);
      return;
    case "call": {
      const word = FUNCTION_WORDS[n.fn] ?? `${n.fn} of`;
      b.say(word, depth);
      n.args.forEach((a, i) => {
        if (i) {
          b.say("and", depth);
        }
        walk(a, b, depth + 1);
      });
      if (!n.args.every(simple)) {
        b.pause(PAUSE.medium);
        b.say(n.fn === "sqrt" || n.fn === "cbrt" ? "end root" : "end", depth);
      }
      b.pause(PAUSE.medium);
      return;
    }
    case "bin":
      switch (n.op) {
        case "+":
        case "-":
          walk(n.a, b, depth);
          b.pause(PAUSE.short);
          b.say(n.op === "+" ? "plus" : "minus", depth);
          walk(n.b, b, depth);
          return;
        case "*":
          walk(n.a, b, depth);
          // "2 x" reads as one term; anything else says times.
          if (!(n.a.t === "num" && (n.b.t === "var" || n.b.t === "call" || n.b.t === "bin"))) b.say("times", depth);
          walk(n.b, b, depth);
          return;
        case "/":
          if (simple(n.a) && simple(n.b)) {
            walk(n.a, b, depth);
            b.say("over", depth);
            walk(n.b, b, depth);
            b.pause(PAUSE.short);
            return;
          }
          b.pause(PAUSE.medium);
          b.say("the fraction", depth);
          b.pause(PAUSE.short);
          walk(n.a, b, depth + 1);
          b.pause(PAUSE.medium);
          b.say("over", depth);
          walk(n.b, b, depth + 1);
          b.pause(PAUSE.medium);
          b.say("end fraction", depth);
          b.pause(PAUSE.medium);
          return;
        case "^": {
          const base = n.a;
          if (simple(base)) walk(base, b, depth);
          else {
            b.say("the quantity", depth);
            walk(base, b, depth + 1);
            b.pause(PAUSE.medium);
            b.say("end quantity", depth);
          }
          if (n.b.t === "num" && n.b.v === 2 && !n.b.name) b.say("squared", depth);
          else if (n.b.t === "num" && n.b.v === 3 && !n.b.name) b.say("cubed", depth);
          else {
            b.say("to the power of", depth);
            walk(n.b, b, depth + 1);
            if (!simple(n.b)) {
              b.pause(PAUSE.medium);
              b.say("end power", depth);
            }
          }
          b.pause(PAUSE.short);
          return;
        }
      }
  }
}

/** Spoken parts of one formula, or of an equation "left = right". Throws on a formula that does not parse. */
export function compileProsody(source: string): ProsodyPart[] {
  const b = new Builder();
  const sides = source.split("=");
  if (sides.length > 2) throw new Error("A formula may have at most one equals sign.");
  sides.forEach((side, i) => {
    if (i) {
      b.pause(PAUSE.long);
      b.say("equals", 0);
    }
    walk(parseExpr(side.trim()), b, 0);
  });
  const last = b.parts.at(-1);
  if (last) last.pauseMs = 0;
  return b.parts;
}

/** The same parts in another speech language, through the app's own fixed word tables. */
export function translateParts(parts: readonly ProsodyPart[], lang: "en" | "ur"): ProsodyPart[] {
  return lang === "en" ? [...parts] : parts.map((p) => ({ ...p, text: translateSpeech(p.text, lang).replace(/[۔.]$/, "") }));
}

/** Plain text for a screen reader: commas where the pauses are. */
export function toPlainText(parts: readonly ProsodyPart[]): string {
  return parts.map((p, i) => p.text + (i < parts.length - 1 ? (p.pauseMs >= PAUSE.short ? ", " : " ") : "")).join("");
}

const escapeXml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** SSML for Polly: breaks and rate only, which neural and generative voices accept. */
export function toSsml(parts: readonly ProsodyPart[], ratePercent = 100): string {
  const body = parts.map((p) => escapeXml(p.text) + (p.pauseMs ? `<break time="${p.pauseMs}ms"/>` : " ")).join("").trim();
  return `<speak><prosody rate="${Math.round(Math.min(200, Math.max(50, ratePercent)))}%">${body}</prosody></speak>`;
}

/** The pitch of the soft tone that shows depth: a fifth higher for each level, from 330 Hz. */
export const depthPitchHz = (depth: number) => 330 * 1.5 ** Math.min(depth, 3);
