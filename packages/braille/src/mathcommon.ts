import type { ExprNode } from "@unseen/engine";

/** Shared helpers for the UEB and Nemeth math renderers. */

/** A number as print digits: whole numbers in full, others with at most 6 significant digits, never exponent notation. */
export function formatNumber(v: number): string {
  if (!Number.isFinite(v)) return "0";
  const abs = Math.abs(v);
  let s = Number.isInteger(abs) ? BigInt(abs).toString() : Number(abs.toPrecision(6)).toString();
  if (s.includes("e")) s = abs.toFixed(Math.min(10, Math.max(0, 6 - Math.floor(Math.log10(abs || 1)))));
  if (s.includes(".")) s = s.replace(/0+$/, "").replace(/\.$/, "");
  return s;
}

/** Precedence: sums 1, products 2, negation 3, powers 4, atoms 5. Fractions group themselves (5). */
export function prec(node: ExprNode): number {
  switch (node.t) {
    case "num":
    case "var":
    case "call":
      return 5;
    case "neg":
      return 3;
    case "bin":
      if (node.op === "+" || node.op === "-") return 1;
      if (node.op === "/") return 5;
      if (node.op === "*") return 2;
      return 4;
  }
}

/** True when a factor written next to another starts with a digit, so the product needs a visible sign. */
export function startsWithDigit(node: ExprNode): boolean {
  switch (node.t) {
    case "num":
      return !node.name;
    case "neg":
      return true;
    case "bin":
      if (node.op === "/") return false;
      return startsWithDigit(node.a);
    default:
      return false;
  }
}

/** True for an integer literal (used for UEB numeric fractions such as 1/2). */
export const isInteger = (node: ExprNode) => node.t === "num" && !node.name && Number.isInteger(node.v) && node.v >= 0;

/** Pretty print in plain text with the same grouping the Braille gets, for the print key. */
export function printExpr(node: ExprNode): string {
  const wrap = (child: ExprNode, need: boolean) => (need ? `(${printExpr(child)})` : printExpr(child));
  switch (node.t) {
    case "num":
      return node.name ?? formatNumber(node.v);
    case "var":
      return node.name;
    case "neg":
      return `-${wrap(node.a, prec(node.a) <= 1)}`;
    case "call":
      return `${node.fn}(${node.args.map(printExpr).join(", ")})`;
    case "bin": {
      const p = prec(node);
      if (node.op === "^") return `${wrap(node.a, prec(node.a) < 5)}^${wrap(node.b, prec(node.b) < 5)}`;
      if (node.op === "/") return `${wrap(node.a, prec(node.a) < 5)}/${wrap(node.b, prec(node.b) < 5)}`;
      if (node.op === "*") {
        const left = wrap(node.a, prec(node.a) < p);
        const right = wrap(node.b, prec(node.b) < p || node.b.t === "neg");
        return startsWithDigit(node.b) ? `${left}*${right}` : `${left}${right}`;
      }
      const right = wrap(node.b, needsRightParens(node.op, node.b));
      return `${printExpr(node.a)} ${node.op} ${right}`;
    }
  }
}

/** The right operand of a sum or difference needs brackets when it is negated, or is a sum after a minus. */
export function needsRightParens(op: "+" | "-", right: ExprNode): boolean {
  return right.t === "neg" || (op === "-" && prec(right) <= 1);
}

const constOf = (node: ExprNode): number | null =>
  node.t === "num" && !node.name ? node.v : node.t === "neg" && node.a.t === "num" && !node.a.name ? -node.a.v : null;
const mk = (v: number): ExprNode => (v < 0 ? { t: "neg", a: { t: "num", v: -v } } : { t: "num", v });

/**
 * Tidy an expression after parameter values are put in: fold constants (2*1 is 2), drop 1* and
 * +0, and turn "+ -4x" into "- 4x". Division of integers that does not come out whole stays a
 * fraction, which reads better in Braille than a long decimal.
 */
export function simplify(node: ExprNode): ExprNode {
  switch (node.t) {
    case "neg": {
      const a = simplify(node.a);
      const c = constOf(a);
      if (c !== null) return mk(-c);
      return a.t === "neg" ? a.a : { t: "neg", a };
    }
    case "call":
      return { ...node, args: node.args.map(simplify) };
    case "bin": {
      const a = simplify(node.a);
      const b = simplify(node.b);
      const ca = constOf(a);
      const cb = constOf(b);
      if (ca !== null && cb !== null) {
        if (node.op !== "/") {
          const v = node.op === "+" ? ca + cb : node.op === "-" ? ca - cb : node.op === "*" ? ca * cb : Math.pow(ca, cb);
          if (Number.isFinite(v)) return mk(v);
        } else if (cb !== 0 && Number.isInteger(ca / cb)) return mk(ca / cb);
      }
      switch (node.op) {
        case "*":
          if (ca === 0 || cb === 0) return mk(0);
          if (ca === 1) return b;
          if (cb === 1) return a;
          if (ca === -1) return simplify({ t: "neg", a: b });
          if (ca !== null && ca < 0) return { t: "neg", a: { t: "bin", op: "*", a: mk(-ca), b } };
          return { t: "bin", op: "*", a, b };
        case "+":
          if (cb === 0) return a;
          if (ca === 0) return b;
          if (b.t === "neg") return { t: "bin", op: "-", a, b: b.a };
          return { t: "bin", op: "+", a, b };
        case "-":
          if (cb === 0) return a;
          if (ca === 0) return simplify({ t: "neg", a: b });
          if (b.t === "neg") return { t: "bin", op: "+", a, b: b.a };
          return { t: "bin", op: "-", a, b };
        case "^":
          if (cb === 1) return a;
          if (cb === 0) return mk(1);
          return { t: "bin", op: "^", a, b };
        case "/":
          if (cb === 1) return a;
          return { t: "bin", op: "/", a, b };
      }
    }
  }
  return node;
}
