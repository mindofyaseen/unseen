import type { ExprNode } from "@unseen/engine";
import { BLANK, GREEK, LETTERS, cell, cells } from "./cells";
import { formatNumber, isInteger, needsRightParens, prec, startsWithDigit } from "./mathcommon";

/**
 * Unified English Braille, uncontracted (grade 1), for labels, titles and the key page,
 * plus UEB technical notation for math when a teacher prefers UEB over Nemeth.
 *
 * Scope (documented in docs/DECISIONS.md, ADR-022): letters, capitals, numbers, common punctuation
 * and the math our diagrams contain. No contractions, so every word is spelled letter by letter,
 * which is how beginning readers and most tactile graphics labels are written.
 */

const CAPITAL = cell("6");
const CAPS_WORD = cells("6 6");
const CAPS_PASSAGE = cells("6 6 6");
const CAPS_END = cells("6 3");
const NUMERIC = cell("3456");
const GRADE1 = cell("56");

/** Digits in UEB are the letters a to j after the numeric indicator. */
const DIGIT: Record<string, string> = {
  "1": LETTERS.a!,
  "2": LETTERS.b!,
  "3": LETTERS.c!,
  "4": LETTERS.d!,
  "5": LETTERS.e!,
  "6": LETTERS.f!,
  "7": LETTERS.g!,
  "8": LETTERS.h!,
  "9": LETTERS.i!,
  "0": LETTERS.j!,
};

/** Print signs and their dots (Guidelines for Technical Material 2014, UKAAF table B018). */
const SIGNS: ReadonlyMap<string, string> = new Map(
  Object.entries({
    ".": "256", ",": "2", "?": "236", "!": "235", ":": "25", ";": "23", "'": "3", "-": "36", "\u2013": "6 36", "\u2014": "6 36", "\u2026": "256 256 256",
    "\u201C": "236", "\u201D": "356", "\u2018": "6 236", "\u2019": "6 356",
    "(": "5 126", ")": "5 345", "[": "46 126", "]": "46 345", "{": "456 126", "}": "456 345", "|": "456 1256",
    "/": "456 34", "\\": "456 16", "+": "5 235", "\u2212": "5 36", "\u00B1": "456 235", "\u2213": "456 36", "\u00D7": "5 236", "*": "5 35", "\u00B7": "5 256", "\u22C5": "5 256", "\u00F7": "5 34",
    "=": "5 2356", "\u2260": "5 2356 4 156", "<": "4 126", ">": "4 345", "\u2264": "456 4 126", "\u2265": "456 4 345", "\u2248": "45 35", "\u2261": "456 123456", "\u221D": "456 5 2356", "~": "4 35",
    "\u221A": "5 146", "\u221E": "3456 123456", "\u222B": "2346", "\u2202": "45 145", "\u2211": "6 46 234", "\u220F": "6 46 1234", "\u2206": "6 46 145",
    "\u2220": "456 246", "\u2225": "3456 123", "\u2234": "6 16", "\u2235": "4 34", "\u25B3": "1246 3456 14 156",
    "\u2190": "1256 246", "\u2191": "1256 346", "\u2192": "1256 135", "\u2193": "1256 146", "\u2194": "1256 2456 1235 135", "\u21D2": "1256 2356 135", "\u21CC": "45 456 2356",
    "\u2032": "2356", "\u2033": "2356 2356", "%": "46 356", "\u00B0": "45 245", "&": "4 12346", "#": "456 1456", "@": "4 1", "_": "46 36", "^": "4 26",
    "$": "4 234", "\u20AC": "4 15", "\u00A3": "4 123", "\u00A2": "4 14", "\u00A5": "4 13456",
  }).map(([sign, dots]) => [sign, cells(dots)] as const),
);

const isLetter = (ch: string) => ch >= "a" && ch <= "z";
const isUpper = (ch: string) => ch >= "A" && ch <= "Z";
const isDigit = (ch: string | undefined) => ch !== undefined && ch >= "0" && ch <= "9";
/** Letters a to j look like digits, so after a number they need the grade 1 indicator. */
const LOOKS_LIKE_DIGIT = new Set("abcdefghij");
const RAISED = /^[\u00B2\u00B3\u00B9\u2070-\u207F]$/;
const LOWERED = /^[\u2080-\u209C]$/;
const RAISE = cell("35");
const LOWER = cell("26");

/** Straight quotation marks as opening and closing ones; an apostrophe stays an apostrophe (rule 7.6). */
const curlQuotes = (text: string) =>
  text
    .replace(/(^|[\s([{\u201C\u2013\u2014-])"/g, "$1\u201C")
    .replace(/"/g, "\u201D")
    .replace(/(^|[\s([{\u201C])['\u2018](\S(?:[^'\u2018\u2019]*\S)?)['\u2019](?=$|[\s)\]}.,;:!?\u201D])/g, "$1\u2018$2\uE000")
    .replace(/\u2019/g, "'")
    .replace(/\uE000/g, "\u2019");

/** Runs of three or more words in capitals, as [first character, character after the last] (rule 8.5). Letters that name points are no words. */
function capitalPassages(text: string): [number, number][] {
  const out: [number, number][] = [];
  const words = [...text.matchAll(/\S+/g)].map((m) => ({ from: m.index, to: m.index + m[0].length, plain: /[a-z]/.test(m[0]), capitals: (m[0].match(/[A-Z]/g) ?? []).length }));
  for (let i = 0; i < words.length; i++) {
    if (words[i]!.plain || !words[i]!.capitals) continue;
    let end = i;
    for (let j = i; j < words.length && !words[j]!.plain; j++) if (words[j]!.capitals) end = j;
    if (end - i >= 2 && words.slice(i, end + 1).filter((w) => w.capitals > 1).length >= 2) out.push([words[i]!.from, words[end]!.to]);
    i = end;
  }
  return out;
}

/** Plain text to uncontracted UEB. Characters with no Braille form are dropped. */
export function ueb(text: string): string {
  const src = curlQuotes(text.normalize("NFC").replace(/[\u00BC-\u00BE\u2150-\u215E]/g, (f) => `\uE001${f.normalize("NFKD")}`).replace(/\s+/g, " ").trim());
  const passages = capitalPassages(src);
  let passage: [number, number] | undefined;
  let out = "";
  let numeric = false;
  let i = 0;
  const level = (indicator: string, inner: string) => {
    // A number or a single letter follows the indicator directly; anything else is grouped, a minus too (7.1 and 7.5).
    out += indicator + (/^(\d+(\.\d+)?|[a-z])$/i.test(inner) ? ueb(inner) : cell("126") + ueb(inner) + cell("345"));
    numeric = false;
  };
  while (i < src.length) {
    if (passage && i === passage[1]) {
      out += CAPS_END;
      passage = undefined;
    }
    const starts = passages.find((p) => p[0] === i);
    if (starts) {
      out += CAPS_PASSAGE;
      passage = starts;
    }
    const ch = src[i]!;
    if (ch === " ") {
      out += BLANK;
      numeric = false;
      i++;
      continue;
    }
    // A point that begins a number is a decimal point; after a letter ("No.16") it is a full stop (6.4.1).
    if (isDigit(ch) || (ch === "." && isDigit(src[i + 1]) && !/[\p{L}\d]/u.test(src[i - 1] ?? " "))) {
      if (!numeric) out += NUMERIC;
      // Decimal points, thousands commas and the line of a simple fraction stay inside the number.
      for (; isDigit(src[i]) || (/[.,\u2044]/.test(src[i] ?? "") && isDigit(src[i + 1])); i++) out += DIGIT[src[i]!] ?? (src[i] === "." ? cell("256") : src[i] === "," ? cell("2") : cell("34"));
      numeric = true;
      continue;
    }
    const run = (kind: RegExp) => {
      let j = i;
      while (kind.test(src[j] ?? "")) j++;
      const inner = src.slice(i, j).normalize("NFKD");
      i = j;
      return inner;
    };
    if (RAISED.test(ch)) {
      level(RAISE, run(RAISED));
      continue;
    }
    if (LOWERED.test(ch)) {
      level(LOWER, run(LOWERED));
      continue;
    }
    if (ch === "^" && /[\w(\u2212-]/.test(src[i + 1] ?? "")) {
      const negative = /^\^[-\u2212](\d+(?:\.\d+)?|[A-Za-z])/.exec(src.slice(i));
      if (negative) level(RAISE, `\u2212${negative[1]}`);
      else out += RAISE;
      i += negative ? negative[0].length : 1;
      numeric = false;
      continue;
    }
    const greek = GREEK.get(ch.toLowerCase());
    if (greek) {
      out += (ch !== ch.toLowerCase() ? CAPITAL : "") + cell("46") + greek;
      numeric = false;
      i++;
      continue;
    }
    const letter = ch.normalize("NFD")[0]!; // without its accent
    if (isUpper(letter)) {
      // A run of two or more capitals is one capitalised word.
      let j = i;
      while (j < src.length && isUpper(src[j]!)) j++;
      if (!passage && j - i >= 2 && !isLetter(src[j] ?? "")) out += CAPS_WORD;
      else if (!passage) j = i + 1;
      if (!passage && j === i + 1) out += CAPITAL;
      if (j === i) j = i + 1;
      for (const c of src.slice(i, j)) out += LETTERS[c.normalize("NFD")[0]!.toLowerCase()];
      i = j;
      numeric = false;
      continue;
    }
    if (isLetter(letter)) {
      if (numeric && LOOKS_LIKE_DIGIT.has(letter)) out += GRADE1;
      out += LETTERS[letter];
      numeric = false;
      i++;
      continue;
    }
    out += SIGNS.get(ch) ?? "";
    // A full stop or a comma after a number does not end it: "4.b" is not 4.2 (6.5.2).
    numeric &&= ch === "." || ch === ",";
    i++;
  }
  if (passage) out += CAPS_END;
  // A dropped character leaves no second blank behind.
  return out.replace(new RegExp(`${BLANK}{2,}`, "g"), BLANK);
}

// ---------------------------------------------------------------- UEB technical math

const OP = {
  plus: cells("5 235"),
  minus: cells("5 36"),
  times: cells("5 236"),
  equals: cells("5 2356"),
  open: cells("5 126"),
  close: cells("5 345"),
  groupOpen: cells("126"),
  groupClose: cells("345"),
  superscript: cells("35"),
  subscript: cells("26"),
  fracOpen: cells("12356"),
  fracLine: cells("46 34"),
  fracClose: cells("23456"),
  numericSlash: cells("34"),
  rootOpen: cells("146"),
  rootClose: cells("346"),
  bar: cells("456 1256"),
  greek: cells("46"),
  comma: cells("2"),
};

/** Builds UEB math while tracking numeric mode, which decides the numeric and grade 1 indicators. */
class UebMath {
  out = "";
  private numeric = false;

  number(text: string) {
    this.out += NUMERIC;
    for (const ch of text) this.out += ch === "." ? cells("256") : DIGIT[ch];
    this.numeric = true;
  }
  letter(ch: string) {
    if (isUpper(ch)) {
      this.out += CAPITAL + LETTERS[ch.toLowerCase()];
    } else {
      if (this.numeric && LOOKS_LIKE_DIGIT.has(ch)) this.out += GRADE1;
      this.out += LETTERS[ch] ?? "";
    }
    this.numeric = false;
  }
  sign(braille: string) {
    this.out += braille;
    this.numeric = false;
  }
}

/** Written after a level indicator: a number or one letter as it is, anything longer grouped. */
function name(b: UebMath, id: string) {
  const cut = id.indexOf("_", 1);
  const main = cut > 0 ? id.slice(0, cut) : id;
  const sub = cut > 0 ? id.slice(cut + 1) : "";
  const greek = GREEK.get(main.toLowerCase());
  if (greek) b.sign((isUpper(main[0]!) ? CAPITAL : "") + OP.greek + greek);
  else for (const part of main.match(/\d+|[A-Za-z]/g) ?? []) if (isDigit(part)) b.number(part); else b.letter(part);
  if (!sub) return;
  b.sign(OP.subscript);
  const single = sub.length === 1 || /^\d+$/.test(sub);
  if (!single) b.sign(OP.groupOpen);
  name(b, sub);
  if (!single) b.sign(OP.groupClose);
}

/** A single "item" in UEB needs no grouping after a level indicator. */
function isItem(node: ExprNode): boolean {
  return node.t === "num" || (node.t === "var" && node.name.length === 1) || node.t === "call" || (node.t === "bin" && node.op === "/");
}

function render(b: UebMath, node: ExprNode): void {
  const group = (child: ExprNode, need: boolean) => {
    if (need) b.sign(OP.open);
    render(b, child);
    if (need) b.sign(OP.close);
  };
  switch (node.t) {
    case "num":
      if (node.name === "pi" || node.name === "tau") name(b, node.name);
      else if (node.name === "e") b.letter("e");
      else b.number(formatNumber(node.v));
      return;
    case "var":
      name(b, node.name);
      return;
    case "neg":
      b.sign(OP.minus);
      group(node.a, prec(node.a) <= 1);
      return;
    case "call":
      return call(b, node.fn, node.args);
    case "bin":
      switch (node.op) {
        case "+":
        case "-":
          render(b, node.a);
          b.sign(node.op === "+" ? OP.plus : OP.minus);
          group(node.b, needsRightParens(node.op, node.b));
          return;
        case "*":
          group(node.a, prec(node.a) < 2);
          if (startsWithDigit(node.b)) b.sign(OP.times);
          group(node.b, prec(node.b) < 2 || node.b.t === "neg");
          return;
        case "/":
          if (isInteger(node.a) && isInteger(node.b)) {
            // Numeric fraction: one numeric indicator covers both numbers.
            b.number(formatNumber((node.a as { v: number }).v));
            b.out += OP.numericSlash;
            for (const ch of formatNumber((node.b as { v: number }).v)) b.out += DIGIT[ch];
            return;
          }
          b.sign(OP.fracOpen);
          render(b, node.a);
          b.sign(OP.fracLine);
          render(b, node.b);
          b.sign(OP.fracClose);
          return;
        case "^":
          group(node.a, prec(node.a) < 5);
          b.sign(OP.superscript);
          if (isItem(node.b)) render(b, node.b);
          else {
            b.sign(OP.groupOpen);
            render(b, node.b);
            b.sign(OP.groupClose);
          }
          return;
      }
  }
}

function call(b: UebMath, fn: string, args: ExprNode[]) {
  const arg = args[0]!;
  switch (fn) {
    case "sqrt":
    case "cbrt":
      b.sign(OP.rootOpen);
      if (fn === "cbrt") {
        b.sign(OP.superscript);
        b.number("3");
      }
      render(b, arg);
      b.sign(OP.rootClose);
      return;
    case "abs":
      b.sign(OP.bar);
      render(b, arg);
      b.sign(OP.bar);
      return;
    case "exp":
      return render(b, { t: "bin", op: "^", a: { t: "num", v: Math.E, name: "e" }, b: arg });
    case "pow":
      return render(b, { t: "bin", op: "^", a: arg, b: args[1]! });
    case "log10":
    case "log2":
      for (const ch of "log") b.letter(ch);
      b.sign(OP.subscript);
      b.number(fn === "log10" ? "10" : "2");
      break;
    default:
      for (const ch of fn) b.letter(ch);
  }
  b.sign(OP.open);
  args.forEach((a, i) => {
    if (i) b.sign(OP.comma);
    render(b, a);
  });
  b.sign(OP.close);
}

/** An expression in UEB technical notation. */
export function uebMath(node: ExprNode): string {
  const b = new UebMath();
  render(b, node);
  return b.out;
}

/** "lhs = expression" in UEB, for example y = x^2. */
export function uebEquation(lhs: string, node: ExprNode): string {
  return `${ueb(lhs)}${BLANK}${OP.equals}${BLANK}${uebMath(node)}`;
}

/** A standalone number in UEB, for axis ends. */
export function uebNumber(v: number): string {
  return (v < 0 ? OP.minus : "") + ueb(formatNumber(v));
}
