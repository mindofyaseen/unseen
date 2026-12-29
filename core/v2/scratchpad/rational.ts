/**
 * Exact rational numbers on bigint, for the step checker. Floats drift ("0.1 + 0.2"), and a checker
 * that says a right step is wrong teaches the wrong lesson, so the checker never uses them.
 */
export interface Rational {
  n: bigint;
  /** Always above 0. */
  d: bigint;
}

const abs = (x: bigint) => (x < 0n ? -x : x);

export function gcd(a: bigint, b: bigint): bigint {
  let x = abs(a);
  let y = abs(b);
  while (y) [x, y] = [y, x % y];
  return x;
}

export function rat(n: bigint | number, d: bigint | number = 1n): Rational {
  let nn = BigInt(n);
  let dd = BigInt(d);
  if (dd === 0n) throw new RangeError("division by zero");
  if (dd < 0n) {
    nn = -nn;
    dd = -dd;
  }
  const g = gcd(nn, dd) || 1n;
  return { n: nn / g, d: dd / g };
}

export const ZERO = rat(0);
export const ONE = rat(1);

/** "3.25" as 13/4, exactly. */
export function parseDecimal(text: string): Rational {
  const [whole = "0", frac = ""] = text.split(".");
  return rat(BigInt((whole || "0") + frac), 10n ** BigInt(frac.length));
}

export const add = (a: Rational, b: Rational) => rat(a.n * b.d + b.n * a.d, a.d * b.d);
export const sub = (a: Rational, b: Rational) => rat(a.n * b.d - b.n * a.d, a.d * b.d);
export const mul = (a: Rational, b: Rational) => rat(a.n * b.n, a.d * b.d);
export const neg = (a: Rational) => ({ n: -a.n, d: a.d });
export function div(a: Rational, b: Rational): Rational {
  if (b.n === 0n) throw new RangeError("division by zero");
  return rat(a.n * b.d, a.d * b.n);
}
export const isZero = (a: Rational) => a.n === 0n;
export const eq = (a: Rational, b: Rational) => a.n === b.n && a.d === b.d;
export const isInteger = (a: Rational) => a.d === 1n;

/** A power with a whole exponent. Negative exponents give the reciprocal. */
export function pow(a: Rational, e: number): Rational {
  let out = ONE;
  for (let i = 0; i < Math.abs(e); i++) out = mul(out, a);
  return e < 0 ? div(ONE, out) : out;
}

/** "7/2", "-3" or "0". */
export function show(a: Rational): string {
  return a.d === 1n ? a.n.toString() : `${a.n}/${a.d}`;
}
