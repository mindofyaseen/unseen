import { docFromEquations } from "@unseen/engine";

/** The Equation form as typed: up to four equations, a title and the ranges as text. */
export interface EquationForm {
  equations: string[];
  title: string;
  xMin: string;
  xMax: string;
  yMin: string;
  yMax: string;
}

export const MAX_EQUATIONS = 4;
export const DEMO_FORM: EquationForm = {
  equations: ["y = x^2 - 4"],
  title: "Parabola y = x^2 - 4",
  xMin: "-4",
  xMax: "4",
  yMin: "-5",
  yMax: "7",
};
export const EMPTY_FORM: EquationForm = {
  equations: [""],
  title: "",
  xMin: "-10",
  xMax: "10",
  yMin: "-10",
  yMax: "10",
};

/** Field ids, so an error sits beside its field and focus goes to the first one. */
export const fieldId = {
  equation: (i: number) => `eq-${i}`,
  title: "eq-title",
  xMin: "eq-xmin",
  xMax: "eq-xmax",
  yMin: "eq-ymin",
  yMax: "eq-ymax",
} as const;

export type FieldErrors = Record<string, string>;

const num = (s: string) => (s.trim() === "" ? NaN : Number(s));

/**
 * Check every field on its own, in the page's order, so each problem is said beside the field that
 * has it and nothing else is cleared (Design Plan, "Review"). Each equation is read by the engine
 * alone; the ranges are numbers with the minimum below the maximum.
 */
export function checkEquationForm(form: EquationForm): {
  errors: FieldErrors;
  first: string | null;
} {
  const errors: FieldErrors = {};
  const x0 = num(form.xMin);
  const x1 = num(form.xMax);
  const y0 = num(form.yMin);
  const y1 = num(form.yMax);
  const xOk = Number.isFinite(x0) && Number.isFinite(x1) && x0 < x1;
  const yOk = Number.isFinite(y0) && Number.isFinite(y1) && y0 < y1;
  const filled = form.equations.map((e) => e.trim());
  if (!filled.some(Boolean))
    errors[fieldId.equation(0)] = "Type an equation, for example y = 2x + 1.";
  filled.forEach((eq, i) => {
    if (!eq) return;
    const one = docFromEquations({
      equations: [eq],
      xRange: xOk ? [x0, x1] : undefined,
      yRange: yOk ? [y0, y1] : undefined,
    });
    if (!one.ok) errors[fieldId.equation(i)] = one.error;
  });
  if (!Number.isFinite(x0))
    errors[fieldId.xMin] = "X minimum must be a number.";
  if (!Number.isFinite(x1))
    errors[fieldId.xMax] = "X maximum must be a number.";
  else if (Number.isFinite(x0) && x1 <= x0)
    errors[fieldId.xMax] = "X maximum must be greater than X minimum.";
  if (!Number.isFinite(y0))
    errors[fieldId.yMin] = "Y minimum must be a number.";
  if (!Number.isFinite(y1))
    errors[fieldId.yMax] = "Y maximum must be a number.";
  else if (Number.isFinite(y0) && y1 <= y0)
    errors[fieldId.yMax] = "Y maximum must be greater than Y minimum.";
  const order = [
    ...form.equations.map((_, i) => fieldId.equation(i)),
    fieldId.title,
    fieldId.xMin,
    fieldId.xMax,
    fieldId.yMin,
    fieldId.yMax,
  ];
  return { errors, first: order.find((id) => errors[id]) ?? null };
}

/** The request for a valid form: the filled equations, the title if any and the ranges. */
export function equationRequest(form: EquationForm) {
  return {
    equations: form.equations.map((e) => e.trim()).filter(Boolean),
    ...(form.title.trim() ? { title: form.title.trim() } : {}),
    xRange: [Number(form.xMin), Number(form.xMax)] as [number, number],
    yRange: [Number(form.yMin), Number(form.yMax)] as [number, number],
  };
}

/** A stable key for what was made, so an edit after Make diagram marks the result as the previous one. */
export const formKey = (form: EquationForm) =>
  JSON.stringify(equationRequest(form));

/** A stored form, checked field by field; anything else is ignored. */
export function parseForm(v: unknown): EquationForm | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const str = (k: string) =>
    typeof o[k] === "string" ? (o[k] as string) : null;
  const eqs = Array.isArray(o.equations)
    ? o.equations
        .filter((e): e is string => typeof e === "string")
        .slice(0, MAX_EQUATIONS)
    : null;
  const [title, xMin, xMax, yMin, yMax] = [
    "title",
    "xMin",
    "xMax",
    "yMin",
    "yMax",
  ].map(str);
  if (!eqs?.length || [title, xMin, xMax, yMin, yMax].some((x) => x === null))
    return null;
  return {
    equations: eqs,
    title: title!,
    xMin: xMin!,
    xMax: xMax!,
    yMin: yMin!,
    yMax: yMax!,
  };
}
