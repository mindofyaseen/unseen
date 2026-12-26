/**
 * Spoken numbers as digits: "one hundred and fifty" is 150, "two point five" is 2.5. One reader for
 * voice commands, questions, spoken maths and the answers of a review.
 */

const SMALL = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const VALUES = new Map([...SMALL.map((w, i) => [w, i] as const), ...TENS.map((w, i) => [w, 20 + 10 * i] as const)]);
const SCALES = new Map([
  ["thousand", 1e3],
  ["million", 1e6],
]);
const isDigits = (w: string | undefined): w is string => w !== undefined && /^\d+(?:\.\d+)?$/.test(w);
const isBig = (w: string | undefined) => w === "hundred" || (w !== undefined && SCALES.has(w));

interface Read {
  value: number;
  /** The word after the number. */
  next: number;
}

/** "five", "twelve" or "twenty five". */
function readSmall(words: readonly string[], i: number): Read | null {
  const value = VALUES.get(words[i] ?? "");
  if (value === undefined) return null;
  const unit = value >= 20 ? VALUES.get(words[i + 1] ?? "") : undefined;
  return unit !== undefined && unit > 0 && unit < 10 ? { value: value + unit, next: i + 2 } : { value, next: i + 1 };
}

/** Up to "nine hundred and ninety nine". Digits count only before a big word: "2 hundred". */
function readHundreds(words: readonly string[], i: number): Read | null {
  const first = isBig(words[i + 1]) ? (words[i] === "a" ? { value: 1, next: i + 1 } : isDigits(words[i]) ? { value: Number(words[i]), next: i + 1 } : readSmall(words, i)) : readSmall(words, i);
  if (!first || words[first.next] !== "hundred") return first;
  return readRest(words, { value: first.value * 100, next: first.next + 1 }, readSmall);
}

/** The smaller part after "hundred" or "thousand", with or without "and"; "one hundred and two hundred" are two numbers. */
function readRest(words: readonly string[], so: Read, read: typeof readSmall): Read {
  const more = read(words, words[so.next] === "and" ? so.next + 1 : so.next);
  return more && !isBig(words[more.next]) ? { value: so.value + more.value, next: more.next } : so;
}

function readNumber(words: readonly string[], i: number): Read | null {
  let so = readHundreds(words, i);
  for (let scale = SCALES.get(words[so?.next ?? -1] ?? ""); so && scale; scale = SCALES.get(words[so.next] ?? "")) {
    so = readRest(words, { value: so.value * scale, next: so.next + 1 }, readHundreds);
  }
  return so;
}

/** "point zero five", after a number or on its own. */
function readDecimals(words: readonly string[], i: number): { digits: string; next: number } | null {
  if (words[i] !== "point") return null;
  let digits = "";
  let next = i + 1;
  for (; ; next++) {
    const value = VALUES.get(words[next] ?? "");
    if (value !== undefined && value < 10) digits += value;
    else if (/^\d+$/.test(words[next] ?? "")) digits += words[next];
    else break;
  }
  return digits ? { digits, next } : null;
}

/** Lower case text with its number words as digits. The other words stay as they are, in single spaces. */
export function withDigits(text: string): string {
  const words = text.replace(/(\d),(?=\d{3}(?!\d))/g, "$1").split(/\s+/);
  const out: string[] = [];
  for (let i = 0; i < words.length; ) {
    const whole = readNumber(words, i) ?? (/^\d+$/.test(words[i]!) ? { value: Number(words[i]), next: i + 1 } : null);
    const part = readDecimals(words, whole?.next ?? i);
    if (part) out.push(`${whole?.value ?? 0}.${part.digits}`);
    else out.push(whole ? String(whole.value) : words[i]!);
    i = part?.next ?? whole?.next ?? i + 1;
  }
  return out.join(" ");
}
