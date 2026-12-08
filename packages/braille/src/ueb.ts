import type { ExprNode } from "@unseen/engine";
import { BLANK, GREEK, LETTERS, THETA, cell, cells } from "./cells";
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

const PUNCTUATION: Record<string, string> = {
  ".": cells("256"),
  ",": cells("2"),
  "?": cells("236"),
  "!": cells("235"),
  ":": cells("25"),
  ";": cells("23"),
  "'": cells("3"),
  "’": cells("3"),
  '"': cells("236"),
  "“": cells("236"),
  "”": cells("356"),
  "-": cells("36"),
  "–": cells("6 36"),
  "—": cells("6 36"),
  "(": cells("5 126"),
  ")": cells("5 345"),
  "[": cells("46 126"),
  "]": cells("46 345"),
  "/": cells("456 34"),
  "+": cells("5 235"),
  "=": cells("5 2356"),
  "×": cells("5 236"),
  "*": cells("5 35"),
  "÷": cells("5 34"),
  "<": cells("4 126"),
  ">": cells("4 345"),
  "%": cells("46 356"),
  "°": cells("45 245"),
  "&": cells("4 12346"),
  "#": cells("456 1456"),
  "@": cells("4 1"),
  "$": cells("4 234"),
  "^": cells("35"),
  "_": cells("46 36"),
  "Ω": cells("6 46 2456"),
  "ω": cells("46 2456"),
  "π": cells("46 1234"),
  "θ": cells("46 1456"),
  "µ": cells("46 134"),
  "μ": cells("46 134"),
  "Δ": cells("6 46 145"),
};

const isLetter = (ch: string) => ch >= "a" && ch <= "z";
const isUpper = (ch: string) => ch >= "A" && ch <= "Z";
const isDigit = (ch: string) => ch >= "0" && ch <= "9";
/** Letters a to j look like digits, so after a number they need the grade 1 indicator. */
const LOOKS_LIKE_DIGIT = new Set("abcdefghij");

/** Plain text to uncontracted UEB. Characters with no Braille form are dropped. */
export function ueb(text: string): string {
  const src = text.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
  let out = "";
  let numeric = false;
  let i = 0;
  while (i < src.length) {
    const ch = src[i]!;
    if (ch === " ") {
      out += BLANK;
      numeric = false;
      i++;
      continue;
    }
    if (isDigit(ch)) {
      if (!numeric) out += NUMERIC;
      out += DIGIT[ch];
      numeric = true;
      i++;
      // A decimal point or a thousands comma inside a number keeps numeric mode.
      if ((src[i] === "." || src[i] === ",") && isDigit(src[i + 1] ?? "")) {
        out += src[i] === "." ? cells("256") : cells("2");
        i++;
      }
      continue;
    }
    if (isUpper(ch)) {
      // A run of two or more capitals is one capitalised word.
      let j = i;
      while (j < src.length && isUpper(src[j]!)) j++;
      const run = j - i;
      const wordEnds = j >= src.length || !isLetter(src[j]!);
      if (run >= 2 && wordEnds) {
        out += CAPS_WORD + [...src.slice(i, j).toLowerCase()].map((c) => LETTERS[c]).join("");
        i = j;
      } else {
        out += CAPITAL + LETTERS[ch.toLowerCase()];
        i++;
      }
      numeric = false;
      continue;
    }
    if (isLetter(ch)) {
      if (numeric && LOOKS_LIKE_DIGIT.has(ch)) out += GRADE1;
      out += LETTERS[ch];
      numeric = false;
      i++;
      continue;
    }
    const mark = PUNCTUATION[ch];
    if (mark) out += mark;
    numeric = false;
    i++;
  }
  return out;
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

function name(b: UebMath, id: string) {
  const greek = GREEK[id.toLowerCase()];
  if (greek) {
    b.sign(isUpper(id[0]!) ? CAPITAL + OP.greek : OP.greek);
    if (greek === "?") b.sign(THETA);
    else b.letter(greek);
    return;
  }
  const [main, sub] = id.split("_", 2) as [string, string | undefined];
  let i = 0;
  while (i < main.length) {
    const ch = main[i]!;
    if (isDigit(ch)) {
      let j = i;
      while (j < main.length && isDigit(main[j]!)) j++;
      b.number(main.slice(i, j));
      i = j;
    } else {
      b.letter(ch);
      i++;
    }
  }
  if (sub) {
    b.sign(OP.subscript);
    const single = sub.length === 1 || /^\d+$/.test(sub);
    if (!single) b.sign(OP.groupOpen);
    name(b, sub);
    if (!single) b.sign(OP.groupClose);
  }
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
      if (node.name === "pi" || node.name === "tau") {
        b.sign(OP.greek);
        b.letter(node.name === "pi" ? "p" : "t");
      } else if (node.name === "e") b.letter("e");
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
