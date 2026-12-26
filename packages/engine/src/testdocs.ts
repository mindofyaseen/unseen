import { assertTactileDoc, TACTILE_SCHEMA_ID, type TactileDoc, type TactileDocInput } from "@unseen/tactile-schema";

/** Test helper: a small valid document with one function element per formula (`f1`, `f2` and so on). */
export function curveDoc(exprs: string | string[], over: Partial<TactileDocInput> & { x?: [number, number]; y?: [number, number] } = {}): TactileDoc {
  const { x = [-10, 10], y = [-10, 10], ...rest } = over;
  return assertTactileDoc({
    schema: TACTILE_SCHEMA_ID,
    id: "test",
    meta: { title: "Test", subject: "math.functions" },
    space: { dimensions: 2, x: { min: x[0], max: x[1] }, y: { min: y[0], max: y[1] } },
    elements: [exprs].flat().map((expr, i) => ({ id: `f${i + 1}`, type: "function" as const, expr })),
    ...rest,
  });
}

/** Test helper: one slider that starts at `value`. */
export const slider = (id: string, value: number, min = -10, max = 10) => ({ id, label: id, value, min, max, step: 0.1 });
