/**
 * Speech marks: when each word and sentence of a narration is heard (ADR-024).
 * Amazon Polly gives exact marks for standard, neural and long-form voices; generative voices give
 * none, so `estimateWordMarks` spreads the words over the audio's length (marked as estimated).
 * Offsets are character positions in the plain text the student reads, never in the SSML.
 */

export interface SpeechMark {
  /** Milliseconds from the start of the audio. */
  t: number;
  type: "word" | "sentence";
  /** Start and end character offsets in the plain text. */
  start: number;
  end: number;
  value: string;
}

const unescape = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

/** Turn Polly's newline delimited JSON into marks on the plain text. Unknown lines are skipped. */
export function parsePollyMarks(ndjson: string, text: string): SpeechMark[] {
  const out: SpeechMark[] = [];
  let wordCursor = 0;
  let sentenceCursor = 0;
  for (const line of ndjson.split("\n")) {
    if (!line.trim()) continue;
    let raw: { time?: unknown; type?: unknown; value?: unknown };
    try {
      raw = JSON.parse(line) as typeof raw;
    } catch {
      continue;
    }
    if ((raw.type !== "word" && raw.type !== "sentence") || typeof raw.time !== "number" || typeof raw.value !== "string") continue;
    const value = unescape(raw.value);
    const from = raw.type === "word" ? wordCursor : sentenceCursor;
    const at = text.indexOf(value, from);
    if (at < 0) continue;
    if (raw.type === "word") wordCursor = at + value.length;
    else sentenceCursor = at + value.length;
    out.push({ t: raw.time, type: raw.type, start: at, end: at + value.length, value });
  }
  return out.sort((a, b) => a.t - b.t || (a.type === "sentence" ? -1 : 1));
}

/** Spread words and sentences over the audio by character length (for voices without marks). */
export function estimateWordMarks(text: string, durationMs: number): SpeechMark[] {
  const words = [...text.matchAll(/\S+/g)];
  if (!words.length || !(durationMs > 0)) return [];
  // Sentence ends get a little extra time, like a spoken pause.
  const weight = (w: string) => w.length + 1 + (/[.!?]$/.test(w) ? 4 : /[,;:]$/.test(w) ? 2 : 0);
  const total = words.reduce((n, m) => n + weight(m[0]), 0);
  const out: SpeechMark[] = [];
  let acc = 0;
  let sentenceStart = true;
  for (const m of words) {
    const t = Math.round((acc / total) * durationMs);
    const start = m.index!;
    if (sentenceStart) {
      const rest = text.slice(start);
      const end = /[.!?](\s|$)/.exec(rest);
      out.push({ t, type: "sentence", start, end: start + (end ? end.index + 1 : rest.length), value: text.slice(start, start + (end ? end.index + 1 : rest.length)) });
    }
    const value = m[0].replace(/[.,;:!?)"']+$/, "") || m[0];
    out.push({ t, type: "word", start, end: start + value.length, value });
    sentenceStart = /[.!?]$/.test(m[0]);
    acc += weight(m[0]);
  }
  return out;
}

/** The word being spoken at `ms`, or null before the first word. */
export function wordAt(marks: SpeechMark[], ms: number): SpeechMark | null {
  let best: SpeechMark | null = null;
  for (const m of marks) {
    if (m.type !== "word") continue;
    if (m.t > ms) break;
    best = m;
  }
  return best;
}
