/**
 * Braille cells as Unicode Braille Patterns (U+2800 to U+283F, six dots).
 * Dot n sets bit n-1, so the cell for dots 1, 3 and 4 is U+2800 + 1 + 4 + 8.
 */

const BASE = 0x2800;

/** One cell from its dot numbers: cell("134") is the letter m. "0" or "" is the blank cell. */
export function cell(dots: string): string {
  let bits = 0;
  for (const d of dots) {
    const n = Number(d);
    if (n >= 1 && n <= 6) bits |= 1 << (n - 1);
  }
  return String.fromCharCode(BASE + bits);
}

/** Several cells, written as dot groups separated by spaces: cells("56 1") is two cells. */
export function cells(groups: string): string {
  return groups
    .trim()
    .split(/\s+/)
    .map((g) => cell(g))
    .join("");
}

/** The raised dots of a cell (1 to 6), or an empty list for a blank cell or a non-Braille character. */
export function dotsOf(ch: string): number[] {
  const code = ch.charCodeAt(0) - BASE;
  if (code < 0 || code > 0x3f) return [];
  const out: number[] = [];
  for (let n = 1; n <= 6; n++) if (code & (1 << (n - 1))) out.push(n);
  return out;
}

/** True when every character is a six-dot Braille cell. */
export function isBraille(text: string): boolean {
  for (const ch of text) {
    const code = ch.charCodeAt(0) - BASE;
    if (code < 0 || code > 0x3f) return false;
  }
  return true;
}

/** Dot numbers of every cell, for tests and for reading Braille aloud: "134 1" style. */
export function toDots(text: string): string {
  return [...text].map((ch) => dotsOf(ch).join("") || "0").join(" ");
}

export const BLANK = cell("");

/** Letters a to z. */
export const LETTERS: Record<string, string> = {
  a: cell("1"),
  b: cell("12"),
  c: cell("14"),
  d: cell("145"),
  e: cell("15"),
  f: cell("124"),
  g: cell("1245"),
  h: cell("125"),
  i: cell("24"),
  j: cell("245"),
  k: cell("13"),
  l: cell("123"),
  m: cell("134"),
  n: cell("1345"),
  o: cell("135"),
  p: cell("1234"),
  q: cell("12345"),
  r: cell("1235"),
  s: cell("234"),
  t: cell("2345"),
  u: cell("136"),
  v: cell("1236"),
  w: cell("2456"),
  x: cell("1346"),
  y: cell("13456"),
  z: cell("1356"),
};

/** Greek letters by English name, as the Latin letter written after a Greek indicator. */
export const GREEK: Record<string, string> = {
  alpha: "a",
  beta: "b",
  gamma: "g",
  delta: "d",
  epsilon: "e",
  theta: "?",
  lambda: "l",
  mu: "m",
  pi: "p",
  rho: "r",
  sigma: "s",
  tau: "t",
  phi: "f",
  omega: "w",
};
/** Theta has its own cell (dots 1456) in both UEB and Nemeth. */
export const THETA = cell("1456");
