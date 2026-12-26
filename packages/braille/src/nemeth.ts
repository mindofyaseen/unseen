import type { ExprNode } from "@unseen/engine";
import { BLANK, GREEK, LETTERS, cell, cells } from "./cells";
import { formatNumber, needsRightParens, prec, startsWithDigit } from "./mathcommon";

/**
 * Nemeth Code for the math our diagrams contain: numbers, letters, + - and products, fractions,
 * powers (with level indicators), roots, absolute value, functions and pi.
 *
 * Rules implemented (Nemeth Code 1972 with BANA updates):
 * - Digits are lower cells. The numeric indicator (dots 3456) comes before a numeral that starts
 *   a line or follows a space, also with a minus sign before it: -5 is 36 3456 26. The decimal
 *   point is dots 46.
 * - Superscripts start with dots 45 (dots 45 45 one level deeper); the baseline indicator
 *   (dots 5) returns before the next symbol on the baseline. Level indicators are written lazily,
 *   only when a symbol actually changes level.
 * - Simple fractions are dots 1456 ... 34 ... 3456; a fraction that holds a fraction uses the
 *   complex indicators (dot 6 before each).
 * - Comparison signs are spaced: " = " is blank, dots 46 13, blank.
 * - A digit directly after a letter reads as a numeric subscript (x1), so a product whose right
 *   factor starts with a digit gets a visible multiplication cross (dots 4 16).
 * Inside UEB text (the key page) Nemeth is wrapped in the opening (456 146) and closing (456 156)
 * Nemeth indicators.
 */

const N = {
  numeric: cell("3456"),
  decimal: cell("46"),
  plus: cell("346"),
  minus: cell("36"),
  cross: cells("4 16"),
  equals: cells("46 13"),
  open: cell("12356"),
  close: cell("23456"),
  baseline: cell("5"),
  superscript: cell("45"),
  subscript: cell("56"),
  fracOpen: cell("1456"),
  fracLine: cell("34"),
  fracClose: cell("3456"),
  radical: cell("345"),
  radicalEnd: cell("12456"),
  radicalIndex: cell("126"),
  bar: cell("1256"),
  greek: cell("46"),
  capital: cell("6"),
  comma: cell("6"),
};

/** Nemeth digits use the lower part of the cell. */
const DIGIT: Record<string, string> = {
  "1": cell("2"),
  "2": cell("23"),
  "3": cell("25"),
  "4": cell("256"),
  "5": cell("26"),
  "6": cell("235"),
  "7": cell("2356"),
  "8": cell("236"),
  "9": cell("35"),
  "0": cell("356"),
};

/** Opening and closing Nemeth indicators, for math inside UEB text. */
export const NEMETH_OPEN = cells("456 146");
export const NEMETH_CLOSE = cells("456 156");

class NemethMath {
  out = "";
  /** Level the last symbol was written at, as its indicators: "" is the baseline, two superscripts are a superscript of a superscript. */
  private written = "";
  /** Level the next symbol belongs to. */
  level = "";
  private afterSpace: boolean;

  constructor(startOfLine = true) {
    this.afterSpace = startOfLine;
  }

  private place() {
    if (this.level !== this.written) {
      this.out += this.level || N.baseline;
      this.written = this.level;
    }
  }
  symbol(braille: string) {
    this.place();
    this.out += braille;
    this.afterSpace = false;
  }
  /** The sign of a negative number. A numeral after it is still the first one after the space. */
  negative() {
    const { afterSpace } = this;
    this.symbol(N.minus);
    this.afterSpace = afterSpace;
  }
  number(text: string) {
    this.place();
    if (this.afterSpace) this.out += N.numeric;
    for (const ch of text) this.out += ch === "." ? N.decimal : DIGIT[ch];
    this.afterSpace = false;
  }
  letter(ch: string) {
    const lower = ch.toLowerCase();
    this.symbol((ch !== lower ? N.capital : "") + (LETTERS[lower] ?? ""));
  }
  /** A numeral written straight after a letter is a numeric subscript in Nemeth: no indicator. */
  subscriptDigits(text: string) {
    this.place();
    for (const ch of text) this.out += DIGIT[ch];
  }
}

function name(b: NemethMath, id: string) {
  const cut = id.indexOf("_", 1);
  const main = cut > 0 ? id.slice(0, cut) : id;
  const sub = cut > 0 ? id.slice(cut + 1) : "";
  const greek = GREEK.get(main.toLowerCase());
  if (greek) b.symbol(N.greek + (main[0] !== main[0]!.toLowerCase() ? N.capital : "") + greek);
  else for (const part of main.match(/\d+|[A-Za-z]/g) ?? []) if (/\d/.test(part)) b.subscriptDigits(part); else b.letter(part);
  if (/^\d+$/.test(sub)) b.subscriptDigits(sub);
  else if (sub) {
    const outer = b.level;
    b.level = outer + N.subscript;
    for (const ch of sub.replace(/[^A-Za-z]/g, "")) b.letter(ch);
    b.level = outer;
  }
}

/** How deep fractions nest inside a node (0 when there is none). */
function fractionDepth(node: ExprNode): number {
  switch (node.t) {
    case "bin": {
      const inner = Math.max(fractionDepth(node.a), fractionDepth(node.b));
      return node.op === "/" ? inner + 1 : inner;
    }
    case "neg":
      return fractionDepth(node.a);
    case "call":
      return Math.max(0, ...node.args.map(fractionDepth));
    default:
      return 0;
  }
}

function render(b: NemethMath, node: ExprNode): void {
  const group = (child: ExprNode, need: boolean) => {
    if (need) b.symbol(N.open);
    render(b, child);
    if (need) b.symbol(N.close);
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
      b.negative();
      group(node.a, prec(node.a) <= 1);
      return;
    case "call":
      return call(b, node.fn, node.args);
    case "bin":
      switch (node.op) {
        case "+":
        case "-":
          render(b, node.a);
          b.symbol(node.op === "+" ? N.plus : N.minus);
          group(node.b, needsRightParens(node.op, node.b));
          return;
        case "*":
          group(node.a, prec(node.a) < 2);
          if (startsWithDigit(node.b)) b.symbol(N.cross);
          group(node.b, prec(node.b) < 2 || node.b.t === "neg");
          return;
        case "/": {
          const complex = fractionDepth(node) > 1 ? N.capital : "";
          b.symbol(complex + N.fracOpen);
          render(b, node.a);
          b.symbol(complex + N.fracLine);
          render(b, node.b);
          b.symbol(complex + N.fracClose);
          return;
        }
        case "^": {
          group(node.a, prec(node.a) < 5);
          const outer = b.level;
          b.level = outer + N.superscript;
          render(b, node.b);
          b.level = outer;
          return;
        }
      }
  }
}

function call(b: NemethMath, fn: string, args: ExprNode[]) {
  const arg = args[0]!;
  switch (fn) {
    case "sqrt":
    case "cbrt":
      if (fn === "cbrt") b.symbol(N.radicalIndex + DIGIT["3"]);
      b.symbol(N.radical);
      render(b, arg);
      b.symbol(N.radicalEnd);
      return;
    case "abs":
      b.symbol(N.bar);
      render(b, arg);
      b.symbol(N.bar);
      return;
    case "exp":
      return render(b, { t: "bin", op: "^", a: { t: "num", v: Math.E, name: "e" }, b: arg });
    case "pow":
      return render(b, { t: "bin", op: "^", a: arg, b: args[1]! });
    case "log10":
    case "log2":
      for (const ch of "log") b.letter(ch);
      b.symbol(N.subscript);
      b.subscriptDigits(fn === "log10" ? "10" : "2");
      b.symbol(N.baseline);
      break;
    default:
      for (const ch of fn) b.letter(ch);
  }
  b.symbol(N.open);
  args.forEach((a, i) => {
    if (i) b.symbol(N.comma);
    render(b, a);
  });
  b.symbol(N.close);
}

/** An expression in Nemeth. `startOfLine` decides whether a leading numeral takes the numeric indicator. */
export function nemeth(node: ExprNode, startOfLine = true): string {
  const b = new NemethMath(startOfLine);
  render(b, node);
  return b.out;
}

/** "lhs = expression" in Nemeth, for example y = x^2 - 4x + 3. */
export function nemethEquation(lhs: string, node: ExprNode): string {
  const left = new NemethMath();
  name(left, lhs);
  // The expression follows a space, so a leading numeral takes the numeric indicator.
  return `${left.out}${BLANK}${N.equals}${BLANK}${nemeth(node, true)}`;
}

/** A standalone number in Nemeth, for axis ends. A minus sign comes first, then the digits. */
export function nemethNumber(v: number): string {
  const size: ExprNode = { t: "num", v: Math.abs(v) };
  return nemeth(v < 0 ? { t: "neg", a: size } : size);
}
