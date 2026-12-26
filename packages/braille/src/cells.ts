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

/** Greek letters: name, print letter and the cell after a Greek indicator, the same in UEB and Nemeth. */
const GREEK_ALPHABET = (
  "alpha \u03B1 1, beta \u03B2 12, gamma \u03B3 1245, delta \u03B4 145, epsilon \u03B5 15, zeta \u03B6 1356, eta \u03B7 156, theta \u03B8 1456, iota \u03B9 24, kappa \u03BA 13, " +
  "lambda \u03BB 123, mu \u03BC 134, nu \u03BD 1345, xi \u03BE 1346, omicron \u03BF 135, pi \u03C0 1234, rho \u03C1 1235, sigma \u03C3 234, tau \u03C4 2345, upsilon \u03C5 136, " +
  "phi \u03C6 124, chi \u03C7 12346, psi \u03C8 13456, omega \u03C9 2456, mu \u00B5 134, sigma \u03C2 234, phi \u03D5 124, theta \u03D1 1456, epsilon \u03F5 15"
).split(", ");

/** The cell of a Greek letter, by its name ("theta") or its small print letter. */
export const GREEK: ReadonlyMap<string, string> = new Map(
  GREEK_ALPHABET.flatMap((entry) => {
    const [name, letter, dots] = entry.split(" ") as [string, string, string];
    return [
      [name, cell(dots)] as const,
      [letter, cell(dots)] as const,
    ];
  }),
);
