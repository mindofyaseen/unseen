import * as Q from "./rational";
import type { Rational } from "./rational";

/**
 * The step checker of the scratchpad. It compares a student's step with the one before and says
 * "consistent", "inconsistent" or "unknown", with a plain reason. It never says consistent when it
 * is not sure: a wrong "well done" is worse than "I cannot check this one".
 *
 * How it decides:
 * - no letter: the arithmetic is worked out exactly ("3 + 4 = 7")
 * - linear equations in one letter: both are solved exactly with fractions and the answers compared
 * - other polynomial equations in one letter: equal when one is a multiple of the other or both
 *   split into the same rational roots; different when a rational root of one fails the other
 * - anything else: both sides are worked out at fixed sample values; the step is consistent when
 *   "left minus right" of the two steps keeps one fixed ratio at every sample
 * - two expressions (no equals sign): the same polynomial, or the same value at every sample;
 *   one sample with two different values proves they differ
 */

export type StepNode =
  | { t: "num"; v: Rational }
  | { t: "var"; name: string }
  | { t: "neg"; a: StepNode }
  | { t: "bin"; op: "+" | "-" | "*" | "/" | "^"; a: StepNode; b: StepNode };

export interface Parsed {
  left: StepNode;
  /** Null for an expression without an equals sign. */
  right: StepNode | null;
  variables: string[];
}

export class ParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ParseError";
  }
}

type Token = { k: "num"; v: string } | { k: "var"; v: string } | { k: "op"; v: string };

const MAX_INPUT = 300;

function tokenize(src: string): Token[] {
  const text = src
    .replace(/[\u2212\u2013\u2014]/g, "-")
    .replace(/[\u00D7\u22C5\u00B7]/g, "*")
    .replace(/\u00F7/g, "/")
    .replace(/\u00B2/g, "^2")
    .replace(/\u00B3/g, "^3");
  if (text.length > MAX_INPUT) throw new ParseError("The step is too long to check.");
  const out: Token[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i]!;
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    const num = /^(\d+(\.\d+)?|\.\d+)/.exec(text.slice(i));
    if (num) {
      out.push({ k: "num", v: num[0] });
      i += num[0].length;
      continue;
    }
    if (/[A-Za-z]/.test(ch)) {
      out.push({ k: "var", v: ch });
      i++;
      continue;
    }
    if ("+-*/^()=".includes(ch)) {
      out.push({ k: "op", v: ch });
      i++;
      continue;
    }
    throw new ParseError(`I cannot read the sign "${ch}".`);
  }
  return out;
}

class Parser {
  private i = 0;
  constructor(private readonly tokens: Token[]) {}

  private peek(): Token | undefined {
    return this.tokens[this.i];
  }
  private isOp(v: string): boolean {
    const t = this.peek();
    return t?.k === "op" && t.v === v;
  }
  private take(): Token {
    const t = this.tokens[this.i++];
    if (!t) throw new ParseError("The step ends too early.");
    return t;
  }

  parse(): { left: StepNode; right: StepNode | null } {
    if (!this.tokens.length) throw new ParseError("The step is empty.");
    const left = this.expr();
    let right: StepNode | null = null;
    if (this.isOp("=")) {
      this.i++;
      right = this.expr();
    }
    if (this.i < this.tokens.length) throw new ParseError(this.isOp("=") ? "A step may have only one equals sign." : `I did not expect "${this.peek()!.v}" there.`);
    return { left, right };
  }

  private expr(): StepNode {
    let node = this.term();
    while (this.isOp("+") || this.isOp("-")) {
      const op = this.take().v as "+" | "-";
      node = { t: "bin", op, a: node, b: this.term() };
    }
    return node;
  }

  private term(): StepNode {
    let node = this.unary();
    for (;;) {
      if (this.isOp("*") || this.isOp("/")) {
        const op = this.take().v as "*" | "/";
        node = { t: "bin", op, a: node, b: this.unary() };
        continue;
      }
      // Implicit multiplication: "2x", "3(x + 1)", "(x + 1)(x - 1)", "xy".
      const t = this.peek();
      if (t && (t.k === "num" || t.k === "var" || (t.k === "op" && t.v === "("))) {
        node = { t: "bin", op: "*", a: node, b: this.power() };
        continue;
      }
      return node;
    }
  }

  private unary(): StepNode {
    if (this.isOp("-")) {
      this.i++;
      return { t: "neg", a: this.unary() };
    }
    if (this.isOp("+")) {
      this.i++;
      return this.unary();
    }
    return this.power();
  }

  private power(): StepNode {
    const base = this.primary();
    if (this.isOp("^")) {
      this.i++;
      return { t: "bin", op: "^", a: base, b: this.unary() };
    }
    return base;
  }

  private primary(): StepNode {
    const t = this.take();
    if (t.k === "num") return { t: "num", v: Q.parseDecimal(t.v) };
    if (t.k === "var") return { t: "var", name: t.v };
    if (t.v === "(") {
      const inner = this.expr();
      if (!this.isOp(")")) throw new ParseError("A bracket is not closed.");
      this.i++;
      return inner;
    }
    throw new ParseError(`I did not expect "${t.v}" there.`);
  }
}

function collect(n: StepNode, out: Set<string>): Set<string> {
  if (n.t === "var") out.add(n.name);
  else if (n.t === "neg") collect(n.a, out);
  else if (n.t === "bin") {
    collect(n.a, out);
    collect(n.b, out);
  }
  return out;
}

/** Parse one step: an expression, or an equation with one equals sign. Throws ParseError. */
export function parseStep(src: string): Parsed {
  const { left, right } = new Parser(tokenize(src)).parse();
  const vars = collect(left, new Set());
  if (right) collect(right, vars);
  return { left, right, variables: [...vars].sort() };
}

/** Exponents above this are not worked out: a school step never needs them, and bigints would grow without end. */
const MAX_EXPONENT = 12;
const MAX_DEGREE = 24;

/** The value of a node, exactly. Null where it has no value (a division by zero) or cannot be worked out. */
export function evaluate(n: StepNode, scope: ReadonlyMap<string, Rational>): Rational | null {
  switch (n.t) {
    case "num":
      return n.v;
    case "var":
      return scope.get(n.name) ?? null;
    case "neg": {
      const a = evaluate(n.a, scope);
      return a && Q.neg(a);
    }
    case "bin": {
      const a = evaluate(n.a, scope);
      const b = evaluate(n.b, scope);
      if (!a || !b) return null;
      switch (n.op) {
        case "+":
          return Q.add(a, b);
        case "-":
          return Q.sub(a, b);
        case "*":
          return Q.mul(a, b);
        case "/":
          return Q.isZero(b) ? null : Q.div(a, b);
        case "^": {
          if (!Q.isInteger(b) || b.n > BigInt(MAX_EXPONENT) || b.n < BigInt(-MAX_EXPONENT)) return null;
          if (Q.isZero(a) && b.n < 0n) return null;
          return Q.pow(a, Number(b.n));
        }
      }
    }
  }
}

/** A polynomial in one letter: coefficients from the constant up. Empty is the zero polynomial. */
export type Poly = Rational[];

const trim = (p: Poly): Poly => {
  const out = [...p];
  while (out.length && Q.isZero(out[out.length - 1]!)) out.pop();
  return out;
};
const degree = (p: Poly) => trim(p).length - 1;
function padd(a: Poly, b: Poly): Poly {
  const out: Poly = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) out.push(Q.add(a[i] ?? Q.ZERO, b[i] ?? Q.ZERO));
  return trim(out);
}
const pscale = (a: Poly, k: Rational): Poly => trim(a.map((c) => Q.mul(c, k)));
const psub = (a: Poly, b: Poly) => padd(a, pscale(b, Q.rat(-1)));
function pmul(a: Poly, b: Poly): Poly {
  if (!a.length || !b.length) return [];
  const out: Poly = Array.from({ length: a.length + b.length - 1 }, () => Q.ZERO);
  a.forEach((x, i) => b.forEach((y, j) => (out[i + j] = Q.add(out[i + j]!, Q.mul(x, y)))));
  return trim(out);
}
function pevaluate(p: Poly, x: Rational): Rational {
  let out = Q.ZERO;
  for (let i = p.length - 1; i >= 0; i--) out = Q.add(Q.mul(out, x), p[i]!);
  return out;
}

/** The node as a polynomial in `v`, or null when it is not one (a letter in a denominator, another letter, a huge power). */
export function toPoly(n: StepNode, v: string): Poly | null {
  switch (n.t) {
    case "num":
      return trim([n.v]);
    case "var":
      return n.name === v ? [Q.ZERO, Q.ONE] : null;
    case "neg": {
      const a = toPoly(n.a, v);
      return a && pscale(a, Q.rat(-1));
    }
    case "bin": {
      const a = toPoly(n.a, v);
      const b = toPoly(n.b, v);
      if (!a || !b) return null;
      if (n.op === "+") return padd(a, b);
      if (n.op === "-") return psub(a, b);
      if (n.op === "*") return degree(a) + degree(b) > MAX_DEGREE ? null : pmul(a, b);
      if (n.op === "/") return degree(b) === 0 ? pscale(a, Q.div(Q.ONE, b[0]!)) : null;
      // A power: only a whole, non negative, constant exponent keeps a polynomial.
      if (degree(b) > 0) return null;
      const e = b[0] ?? Q.ZERO;
      if (!Q.isInteger(e) || e.n < 0n || e.n > BigInt(MAX_EXPONENT) || degree(a) * Number(e.n) > MAX_DEGREE) return null;
      let out: Poly = [Q.ONE];
      for (let i = 0n; i < e.n; i++) out = pmul(out, a);
      return out;
    }
  }
}

/** Is a a constant multiple (not zero) of b? */
function proportional(a: Poly, b: Poly): boolean {
  if (a.length !== b.length || !a.length) return false;
  const k = Q.div(a.at(-1)!, b.at(-1)!);
  return a.every((c, i) => Q.eq(c, Q.mul(k, b[i]!)));
}

const LIMIT_ROOT_SEARCH = 1_000_000n;

function divisors(n: bigint): bigint[] {
  const x = n < 0n ? -n : n;
  const out: bigint[] = [];
  for (let i = 1n; i * i <= x; i++) {
    if (x % i === 0n) {
      out.push(i);
      if (i * i !== x) out.push(x / i);
    }
  }
  return out;
}

/** Divide by (x - r), for a known root r. */
function deflate(p: Poly, r: Rational): Poly {
  const out: Poly = Array.from({ length: p.length - 1 }, () => Q.ZERO);
  let carry = Q.ZERO;
  for (let i = p.length - 1; i >= 1; i--) {
    carry = Q.add(Q.mul(carry, r), p[i]!);
    out[i - 1] = carry;
  }
  return trim(out);
}

/**
 * The rational roots of a polynomial (rational root theorem), and whether they are all of its roots.
 * Null when the coefficients are too large to search.
 */
export function rationalRoots(input: Poly): { roots: Rational[]; complete: boolean } | null {
  let p = trim(input);
  const deg = p.length - 1;
  if (deg < 1) return { roots: [], complete: deg === 0 };
  const lcm = p.reduce((m, c) => (m * c.d) / Q.gcd(m, c.d), 1n);
  p = p.map((c) => Q.rat((c.n * lcm) / c.d));
  const roots: Rational[] = [];
  let found = 0;
  while (p.length > 1 && Q.isZero(p[0]!)) {
    if (!roots.length) roots.push(Q.ZERO);
    p = p.slice(1);
    found++;
  }
  if (p.length > 1) {
    const a0 = p[0]!.n;
    const an = p.at(-1)!.n;
    const size = (x: bigint) => (x < 0n ? -x : x);
    if (size(a0) > LIMIT_ROOT_SEARCH || size(an) > LIMIT_ROOT_SEARCH) return null;
    for (const num of divisors(a0)) {
      for (const den of divisors(an)) {
        for (const sign of [1n, -1n]) {
          const r = Q.rat(sign * num, den);
          if (roots.some((x) => Q.eq(x, r))) continue;
          let hit = false;
          while (p.length > 1 && Q.isZero(pevaluate(p, r))) {
            p = deflate(p, r);
            found++;
            hit = true;
          }
          if (hit) roots.push(r);
        }
      }
    }
  }
  return { roots, complete: found === deg };
}

export type Verdict = "consistent" | "inconsistent" | "unknown";

export interface CheckResult {
  verdict: Verdict;
  /** One plain sentence for the student. */
  reason: string;
  /** A value that shows the difference, when there is one, for example "x = 3". */
  witness?: string;
}

/** Fixed sample values: no zero or one, which hide many mistakes, and fractions that rarely cancel. */
const SAMPLES: Rational[] = [Q.rat(-3), Q.rat(7, 3), Q.rat(-1, 2), Q.rat(5), Q.rat(11, 4), Q.rat(-13, 5), Q.rat(2), Q.rat(17, 7), Q.rat(-7), Q.rat(3, 8)];
const MIN_SAMPLES = 5;

const diff = (p: Parsed): StepNode => (p.right ? { t: "bin", op: "-", a: p.left, b: p.right } : p.left);

function scopes(vars: string[]): Map<string, Rational>[] {
  return SAMPLES.map((_, k) => new Map(vars.map((v, j) => [v, SAMPLES[(k + 3 * j) % SAMPLES.length]!])));
}

const showScope = (s: Map<string, Rational>) => [...s].map(([v, x]) => `${v} = ${Q.show(x)}`).join(", ");

const result = (verdict: Verdict, reason: string, witness?: string): CheckResult => (witness ? { verdict, reason, witness } : { verdict, reason });

/** Check one line of arithmetic, for example "3 + 4 = 7". */
export function checkArithmetic(src: string): CheckResult {
  let p: Parsed;
  try {
    p = parseStep(src);
  } catch (e) {
    return result("unknown", `I could not read that step: ${(e as Error).message}`);
  }
  if (!p.right) return result("unknown", "There is no equals sign to check.");
  if (p.variables.length) return result("unknown", "This step has a letter; it is not plain arithmetic.");
  const l = evaluate(p.left, new Map());
  const r = evaluate(p.right, new Map());
  if (!l || !r) return result("unknown", "Part of this step has no value, for example a division by zero.");
  if (Q.eq(l, r)) return result("consistent", `Both sides are ${Q.show(l)}.`);
  return result("inconsistent", `The left side is ${Q.show(l)} but the right side is ${Q.show(r)}.`);
}

const solutionWords = (p: Poly, v: string): string => {
  const d = degree(p);
  if (d < 0) return `every value of ${v}`;
  if (d === 0) return `no value of ${v}`;
  return `${v} = ${Q.show(Q.div(Q.neg(p[0] ?? Q.ZERO), p[1]!))}`;
};

function comparePolyEquations(a: Poly, b: Poly, v: string): CheckResult {
  const da = degree(a);
  const db = degree(b);
  if (da < 0 && db < 0) return result("consistent", `Both steps are true for every value of ${v}.`);
  if (da < 0 || db < 0) {
    return result("inconsistent", da < 0 ? `The last step is true for every value of ${v}, but this step is not.` : `This step is true for every value of ${v}, but the last step is not.`);
  }
  if (da === 0 && db === 0) return result("consistent", `Neither step has a solution.`);
  if (proportional(a, b)) {
    return da === 1 ? result("consistent", `Both steps give ${solutionWords(a, v)}.`) : result("consistent", "This step is the last one multiplied or divided by a number.");
  }
  if (da <= 1 && db <= 1) {
    return result("inconsistent", `The last step gives ${solutionWords(a, v)}, but this step gives ${solutionWords(b, v)}.`, da === 1 ? solutionWords(a, v) : solutionWords(b, v));
  }
  const ra = rationalRoots(a);
  const rb = rationalRoots(b);
  if (!ra || !rb) return result("unknown", "The numbers are too large for me to check this step.");
  const outside = (roots: Rational[], other: Poly) => roots.find((r) => !Q.isZero(pevaluate(other, r)));
  const onlyA = outside(ra.roots, b);
  if (onlyA) return result("inconsistent", `${v} = ${Q.show(onlyA)} makes the last step true but not this one.`, `${v} = ${Q.show(onlyA)}`);
  const onlyB = outside(rb.roots, a);
  if (onlyB) return result("inconsistent", `${v} = ${Q.show(onlyB)} makes this step true but not the last one.`, `${v} = ${Q.show(onlyB)}`);
  if (ra.complete && rb.complete) {
    const list = ra.roots.map((r) => `${v} = ${Q.show(r)}`).join(" or ");
    return result("consistent", ra.roots.length ? `Both steps have the same solutions: ${list}.` : "Neither step has a solution.");
  }
  return result("unknown", "I cannot be sure this step follows; ask your teacher to check it.");
}

/** Equations compared by "left minus right" at the samples: one fixed ratio means the same equation. */
function sampleEquations(a: StepNode, b: StepNode, vars: string[]): CheckResult {
  let ratio: Rational | null = null;
  let valid = 0;
  let sameRatio = true;
  for (const s of scopes(vars)) {
    const x = evaluate(a, s);
    const y = evaluate(b, s);
    if (!x || !y) continue;
    valid++;
    if (Q.isZero(x) !== Q.isZero(y)) {
      const w = showScope(s);
      return result("inconsistent", Q.isZero(x) ? `${w} makes the last step true but not this one.` : `${w} makes this step true but not the last one.`, w);
    }
    if (Q.isZero(x)) continue;
    const k = Q.div(x, y);
    if (ratio && !Q.eq(ratio, k)) sameRatio = false;
    ratio ??= k;
  }
  if (valid < MIN_SAMPLES) return result("unknown", "I could not try enough values to check this step.");
  if (sameRatio) return result("consistent", "The step matches the last one at every value I tried.");
  return result("unknown", "I cannot be sure this step follows; ask your teacher to check it.");
}

function compareExpressions(a: StepNode, b: StepNode, vars: string[]): CheckResult {
  if (vars.length <= 1) {
    const v = vars[0] ?? "x";
    const pa = toPoly(a, v);
    const pb = toPoly(b, v);
    if (pa && pb) {
      const d = psub(pa, pb);
      if (!d.length) return result("consistent", "Both expressions are the same.");
      const at = SAMPLES.find((x) => !Q.isZero(pevaluate(d, x))) ?? Q.ZERO;
      const w = vars.length ? `${v} = ${Q.show(at)}` : undefined;
      return result("inconsistent", w ? `At ${w} the last step is ${Q.show(pevaluate(pa, at))} but this step is ${Q.show(pevaluate(pb, at))}.` : `The last step is ${Q.show(pevaluate(pa, at))} but this step is ${Q.show(pevaluate(pb, at))}.`, w);
    }
  }
  let valid = 0;
  for (const s of scopes(vars)) {
    const x = evaluate(a, s);
    const y = evaluate(b, s);
    if (!x || !y) continue;
    valid++;
    if (!Q.eq(x, y)) {
      const w = showScope(s);
      return result("inconsistent", `At ${w} the last step is ${Q.show(x)} but this step is ${Q.show(y)}.`, w);
    }
  }
  if (valid < MIN_SAMPLES) return result("unknown", "I could not try enough values to check this step.");
  return result("consistent", "Both expressions have the same value at every value I tried.");
}

/**
 * Does `next` follow from `prev`? Both are steps as the student wrote them: "2x + 3 = 13", then
 * "2x = 10". A step with no letter is checked as arithmetic on its own.
 */
export function checkStep(prev: string, next: string): CheckResult {
  let b: Parsed;
  try {
    b = parseStep(next);
  } catch (e) {
    return result("unknown", `I could not read this step: ${(e as Error).message}`);
  }
  if (b.right && !b.variables.length) return checkArithmetic(next);
  let a: Parsed;
  try {
    a = parseStep(prev);
  } catch (e) {
    return result("unknown", `I could not read the last step: ${(e as Error).message}`);
  }
  if (!!a.right !== !!b.right) return result("unknown", "One step is an equation and the other is not, so I cannot compare them.");
  const vars = [...new Set([...a.variables, ...b.variables])].sort();
  if (!a.right) return compareExpressions(a.left, b.left, vars);
  if (vars.length === 1) {
    const pa = toPoly(diff(a), vars[0]!);
    const pb = toPoly(diff(b), vars[0]!);
    if (pa && pb) return comparePolyEquations(pa, pb, vars[0]!);
  }
  return sampleEquations(diff(a), diff(b), vars);
}
