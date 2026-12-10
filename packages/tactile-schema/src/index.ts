import { z } from "zod";
import { TactileDocSchema, type TactileDoc } from "./schema";

export * from "./schema";

export interface SchemaIssue {
  /** Dotted path to the problem, for example "elements.2.from". */
  path: string;
  message: string;
}

export type ParseResult = { ok: true; doc: TactileDoc } | { ok: false; issues: SchemaIssue[] };

/**
 * Validate unknown input (AI output, API bodies, stored rows) as a Tactile document.
 * Never throws. Issues are short and readable so they can be sent back to a model for repair.
 */
export function parseTactileDoc(input: unknown): ParseResult {
  const result = TactileDocSchema.safeParse(input);
  if (result.success) return { ok: true, doc: result.data };
  return {
    ok: false,
    issues: result.error.issues.map((issue) => ({
      path: issue.path.map(String).join("."),
      message: issue.message,
    })),
  };
}

/** Validate and throw a readable error. Use only for trusted input such as fixtures. */
export function assertTactileDoc(input: unknown): TactileDoc {
  const result = parseTactileDoc(input);
  if (!result.ok) {
    const detail = result.issues.map((i) => `${i.path || "(root)"}: ${i.message}`).join("; ");
    throw new Error(`Invalid Tactile document: ${detail}`);
  }
  return result.doc;
}

/** JSON Schema (draft 2020-12) for Tactile JSON v1, for model tool definitions and external adopters. */
export function tactileJsonSchema(): Record<string, unknown> {
  return z.toJSONSchema(TactileDocSchema, { target: "draft-2020-12", io: "input", unrepresentable: "any" }) as Record<
    string,
    unknown
  >;
}

export * from "./share";
