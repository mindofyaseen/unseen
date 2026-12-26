import { assertTactileDoc, TACTILE_SCHEMA_ID, type TactileDoc, type TactileDocInput } from "@unseen/tactile-schema";
import { byPlace, deriveFunctionLandmarks, functionOf, shorten } from "./analysis";
import { tryCompileExpr } from "./expr";

/**
 * Equation to Tactile (F06): build an exact document from typed equations, with no AI.
 * This is the zero-cost, zero-error path for teachers who know the function.
 */

export interface EquationInput {
  /** One to four expressions in x, for example "x^2 - 4x + 3" or "y = sin(x)". */
  equations: string[];
  title?: string;
  /** Visible x range. Default [-10, 10]. */
  xRange?: [number, number];
  /** Visible y range. Default: fitted to the curves. */
  yRange?: [number, number];
  id?: string;
  locale?: string;
}

export type EquationResult = { ok: true; doc: TactileDoc } | { ok: false; error: string };

const SOUNDS = ["sine", "triangle", "square", "sawtooth"] as const;

/** A "nice" grid step (1, 2 or 5 times a power of ten) giving about 10 lines. */
export function niceStep(range: number, target = 10): number {
  const raw = range / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const n = raw / mag;
  return (n < 1.5 ? 1 : n < 3.5 ? 2 : n < 7.5 ? 5 : 10) * mag;
}

function stripLhs(eq: string): string {
  const m = /^\s*(?:y|f\s*\(\s*x\s*\))\s*=\s*(.+)$/i.exec(eq);
  return (m ? m[1]! : eq).trim();
}

function fitY(fns: ((x: number) => number)[], x0: number, x1: number): [number, number] {
  const values: number[] = [];
  for (const f of fns) {
    for (let i = 0; i <= 400; i++) {
      const v = f(x0 + ((x1 - x0) * i) / 400);
      if (Number.isFinite(v)) values.push(v);
    }
  }
  if (values.length === 0) return [-10, 10];
  values.sort((a, b) => a - b);
  // Trim the outer 3 percent so asymptotes (1/x, tan) do not flatten the picture.
  const lo = values[Math.floor(values.length * 0.03)]!;
  const hi = values[Math.ceil(values.length * 0.97) - 1]!;
  let min = Math.min(lo, 0);
  let max = Math.max(hi, 0);
  if (max - min < 1e-9) {
    min -= 1;
    max += 1;
  }
  const pad = (max - min) * 0.1;
  return [min - pad, max + pad];
}

export function docFromEquations(input: EquationInput): EquationResult {
  const equations = input.equations.map((e) => e.trim()).filter(Boolean);
  if (equations.length === 0) return { ok: false, error: "Type at least one equation." };
  if (equations.length > 4) return { ok: false, error: "Use at most four equations." };

  const exprs: string[] = [];
  for (const eq of equations) {
    const expr = stripLhs(eq);
    if (expr.length > 500) return { ok: false, error: "An equation can have at most 500 characters." };
    const compiled = tryCompileExpr(expr);
    if (!compiled.ok) return { ok: false, error: `Cannot read "${eq}": ${compiled.error}` };
    const extra = [...compiled.fn.variables].filter((v) => v !== "x");
    if (extra.length) return { ok: false, error: `"${eq}" uses ${extra.join(", ")}. Use only x.` };
    exprs.push(expr);
  }

  const [x0, x1] = input.xRange ?? [-10, 10];
  if (!(Number.isFinite(x0) && Number.isFinite(x1) && x0 < x1)) return { ok: false, error: "The x range is invalid." };
  const fns = exprs.map((e) => functionOf(e, {}));
  const [y0, y1] = input.yRange ?? fitY(fns, x0, x1);
  if (!(Number.isFinite(y0) && Number.isFinite(y1) && y0 < y1)) return { ok: false, error: "The y range is invalid." };

  const draft: TactileDocInput = {
    schema: TACTILE_SCHEMA_ID,
    id: input.id ?? `eq-${Date.now().toString(36)}`,
    meta: {
      title: shorten(input.title ?? equations.map((e) => (e.includes("=") ? e : `y = ${e}`)).join(" and "), 200),
      subject: "math.functions",
      locale: input.locale ?? "en",
      source: { kind: "equation" },
      confidence: "high",
      verification: { status: "ai_verified" },
    },
    space: {
      dimensions: 2,
      x: { min: x0, max: x1, label: "x" },
      y: { min: y0, max: y1, label: "y" },
      grid: { major: niceStep(x1 - x0) },
    },
    elements: exprs.map((expr, i) => ({
      id: `f${i + 1}`,
      type: "function" as const,
      expr,
      label: exprs.length === 1 ? "the curve" : `curve ${i + 1}`,
      sound: SOUNDS[i % SOUNDS.length],
    })),
  };

  const doc = assertTactileDoc(draft);
  const landmarks = deriveFunctionLandmarks(doc);
  const stops = byPlace(landmarks, doc.space).length;
  return {
    ok: true,
    doc: assertTactileDoc({
      ...draft,
      landmarks,
      narration: {
        summary: `${exprs.length === 1 ? "One curve" : `${exprs.length} curves`} with ${stops} key point${stops === 1 ? "" : "s"}.`,
        tour: landmarks.slice(0, 12).map((l) => l.say ?? l.kind),
      },
    }),
  };
}
