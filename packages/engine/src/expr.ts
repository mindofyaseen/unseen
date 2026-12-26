/**
 * A small, safe math expression compiler. No eval, no Function constructor.
 *
 * Supports a math.js compatible subset used by Tactile JSON `function` elements:
 *   numbers (1, 2.5, 1e-3), variables (x and param ids), constants pi and e,
 *   + - * / ^ (right associative), unary + and -, parentheses, implicit multiplication
 *   between a number and a name or parenthesis ("2x", "3(x+1)", "2 pi"),
 *   functions: sin cos tan asin acos atan sinh cosh tanh sqrt cbrt abs exp ln log log10 log2
 *   floor ceil round sign min max pow.
 */

export type Scope = Readonly<Record<string, number>>;
export type CompiledExpr = ((scope: Scope) => number) & { readonly variables: ReadonlySet<string> };

export class ExprError extends Error {
  constructor(
    message: string,
    readonly position: number,
  ) {
    super(`${message} at position ${position}`);
    this.name = "ExprError";
  }
}

type Token =
  | { kind: "num"; value: number; pos: number }
  | { kind: "name"; value: string; pos: number }
  | { kind: "op"; value: "+" | "-" | "*" | "/" | "^" | "(" | ")" | ","; pos: number }
  | { kind: "end"; pos: number };

const MAX_LENGTH = 500;
const MAX_DEPTH = 64;

function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i]!;
    if (ch === " " || ch === "\t" || ch === "\n") {
      i++;
      continue;
    }
    if ((ch >= "0" && ch <= "9") || (ch === "." && /[0-9]/.test(src[i + 1] ?? ""))) {
      const match = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(src.slice(i));
      if (!match) throw new ExprError("bad number", i);
      tokens.push({ kind: "num", value: Number(match[0]), pos: i });
      i += match[0].length;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      const match = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i))!;
      tokens.push({ kind: "name", value: match[0], pos: i });
      i += match[0].length;
      continue;
    }
    if (ch === "*" && src[i + 1] === "*") {
      tokens.push({ kind: "op", value: "^", pos: i });
      i += 2;
      continue;
    }
    if ("+-*/^(),".includes(ch)) {
      tokens.push({ kind: "op", value: ch as "+", pos: i });
      i++;
      continue;
    }
    throw new ExprError(`unexpected character "${ch}"`, i);
  }
  tokens.push({ kind: "end", pos: src.length });
  return tokens;
}

type Node =
  | { t: "num"; v: number; /** Set for named constants (pi, e, tau) so Braille can spell them. */ name?: string }
  | { t: "var"; name: string }
  | { t: "neg"; a: Node }
  | { t: "bin"; op: "+" | "-" | "*" | "/" | "^"; a: Node; b: Node }
  | { t: "call"; fn: string; args: Node[] };

const CONSTANTS: Record<string, number> = { pi: Math.PI, PI: Math.PI, e: Math.E, E: Math.E, tau: 2 * Math.PI };

const FUNCTIONS: Record<string, { arity: number | "n"; fn: (...args: number[]) => number }> = {
  sin: { arity: 1, fn: Math.sin },
  cos: { arity: 1, fn: Math.cos },
  tan: { arity: 1, fn: Math.tan },
  asin: { arity: 1, fn: Math.asin },
  acos: { arity: 1, fn: Math.acos },
  atan: { arity: 1, fn: Math.atan },
  sinh: { arity: 1, fn: Math.sinh },
  cosh: { arity: 1, fn: Math.cosh },
  tanh: { arity: 1, fn: Math.tanh },
  sqrt: { arity: 1, fn: Math.sqrt },
  cbrt: { arity: 1, fn: Math.cbrt },
  abs: { arity: 1, fn: Math.abs },
  exp: { arity: 1, fn: Math.exp },
  ln: { arity: 1, fn: Math.log },
  log: { arity: 1, fn: Math.log },
  log10: { arity: 1, fn: Math.log10 },
  log2: { arity: 1, fn: Math.log2 },
  floor: { arity: 1, fn: Math.floor },
  ceil: { arity: 1, fn: Math.ceil },
  round: { arity: 1, fn: Math.round },
  sign: { arity: 1, fn: Math.sign },
  pow: { arity: 2, fn: Math.pow },
  min: { arity: "n", fn: Math.min },
  max: { arity: "n", fn: Math.max },
};

class Parser {
  private i = 0;
  private depth = 0;
  readonly variables = new Set<string>();

  constructor(private readonly tokens: Token[]) {}

  private peek(): Token {
    return this.tokens[this.i]!;
  }
  private next(): Token {
    return this.tokens[this.i++]!;
  }
  private isOp(value: string): boolean {
    const t = this.peek();
    return t.kind === "op" && t.value === value;
  }
  private expectOp(value: string): void {
    const t = this.next();
    if (t.kind !== "op" || t.value !== value) throw new ExprError(`expected "${value}"`, t.pos);
  }
  private enter(pos: number): void {
    if (++this.depth > MAX_DEPTH) throw new ExprError("expression nested too deeply", pos);
  }

  parse(): Node {
    const node = this.additive();
    const t = this.peek();
    if (t.kind !== "end") throw new ExprError("unexpected token", t.pos);
    return node;
  }

  private additive(): Node {
    let node = this.multiplicative();
    while (this.isOp("+") || this.isOp("-")) {
      const op = (this.next() as { value: "+" | "-" }).value;
      node = { t: "bin", op, a: node, b: this.multiplicative() };
    }
    return node;
  }

  private multiplicative(): Node {
    let node = this.unary();
    for (;;) {
      if (this.isOp("*") || this.isOp("/")) {
        const op = (this.next() as { value: "*" | "/" }).value;
        node = { t: "bin", op, a: node, b: this.unary() };
        continue;
      }
      // Implicit multiplication: "2x", "2 pi", "3(x+1)", "(x+1)(x-1)", "x sin(x)".
      const t = this.peek();
      if (t.kind === "name" || t.kind === "num" || (t.kind === "op" && t.value === "(")) {
        node = { t: "bin", op: "*", a: node, b: this.unary() };
        continue;
      }
      return node;
    }
  }

  private unary(): Node {
    if (this.isOp("-")) {
      const t = this.next();
      this.enter(t.pos);
      const node: Node = { t: "neg", a: this.unary() };
      this.depth--;
      return node;
    }
    if (this.isOp("+")) {
      this.next();
      return this.unary();
    }
    return this.power();
  }

  private power(): Node {
    const base = this.primary();
    if (this.isOp("^")) {
      const t = this.next();
      this.enter(t.pos);
      // Right associative, and the exponent may carry its own sign: 2^-x.
      const exponent = this.unary();
      this.depth--;
      return { t: "bin", op: "^", a: base, b: exponent };
    }
    return base;
  }

  private primary(): Node {
    const t = this.next();
    if (t.kind === "num") return { t: "num", v: t.value };
    if (t.kind === "op" && t.value === "(") {
      this.enter(t.pos);
      const inner = this.additive();
      this.expectOp(")");
      this.depth--;
      return inner;
    }
    if (t.kind === "name") {
      if (this.isOp("(") && Object.hasOwn(FUNCTIONS, t.value)) {
        this.next();
        this.enter(t.pos);
        const args: Node[] = [];
        if (!this.isOp(")")) {
          args.push(this.additive());
          while (this.isOp(",")) {
            this.next();
            args.push(this.additive());
          }
        }
        this.expectOp(")");
        this.depth--;
        const spec = FUNCTIONS[t.value]!;
        if (spec.arity === "n" ? args.length === 0 : args.length !== spec.arity) {
          throw new ExprError(`wrong number of arguments for ${t.value}`, t.pos);
        }
        return { t: "call", fn: t.value, args };
      }
      if (Object.hasOwn(FUNCTIONS, t.value)) throw new ExprError(`function ${t.value} needs parentheses`, t.pos);
      if (Object.hasOwn(CONSTANTS, t.value)) return { t: "num", v: CONSTANTS[t.value]!, name: t.value.toLowerCase() };
      this.variables.add(t.value);
      return { t: "var", name: t.value };
    }
    throw new ExprError("expected a number, name or (", t.pos);
  }
}

/** Turn the tree into nested functions once, so that evaluating it is plain calls without reading the tree again. */
function build(node: Node): (scope: Scope) => number {
  switch (node.t) {
    case "num": {
      const { v } = node;
      return () => v;
    }
    case "var": {
      const { name } = node;
      return (scope) => {
        const v = scope[name];
        return typeof v === "number" ? v : Number.NaN; // also for inherited names such as "constructor"
      };
    }
    case "neg": {
      const a = build(node.a);
      return (scope) => -a(scope);
    }
    case "bin": {
      const a = build(node.a);
      const b = build(node.b);
      switch (node.op) {
        case "+":
          return (scope) => a(scope) + b(scope);
        case "-":
          return (scope) => a(scope) - b(scope);
        case "*":
          return (scope) => a(scope) * b(scope);
        case "/":
          return (scope) => a(scope) / b(scope);
        case "^":
          return (scope) => Math.pow(a(scope), b(scope));
      }
    }
    case "call": {
      const { fn } = FUNCTIONS[node.fn]!;
      const args = node.args.map(build);
      const [a, b] = args;
      if (args.length === 1) return (scope) => fn(a!(scope));
      if (args.length === 2) return (scope) => fn(a!(scope), b!(scope));
      return (scope) => fn(...args.map((arg) => arg(scope)));
    }
  }
}

/** Syntax tree of an expression, for renderers such as Nemeth and UEB Braille. */
export type ExprNode = Node;

/** Parse an expression into its syntax tree. Throws ExprError on bad syntax. */
export function parseExpr(src: string): ExprNode {
  if (src.length > MAX_LENGTH) throw new ExprError("expression too long", MAX_LENGTH);
  return new Parser(tokenize(src)).parse();
}

/** Compile an expression once, evaluate it many times. Throws ExprError on bad syntax. */
export function compileExpr(src: string): CompiledExpr {
  if (src.length > MAX_LENGTH) throw new ExprError("expression too long", MAX_LENGTH);
  const parser = new Parser(tokenize(src));
  const fn = build(parser.parse()) as CompiledExpr;
  Object.defineProperty(fn, "variables", { value: parser.variables, enumerable: true });
  return fn;
}

/** Compile without throwing. */
export function tryCompileExpr(src: string): { ok: true; fn: CompiledExpr } | { ok: false; error: string } {
  try {
    return { ok: true, fn: compileExpr(src) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}
