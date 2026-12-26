import type { Job } from "./pipeline";

/** What the confidence means, in the words API_HANDOFF asks for. */
export const CONFIDENCE_MEANING: Record<
  NonNullable<Job["confidence"]>,
  string
> = {
  high: "High confidence: every check agreed.",
  medium: "Medium confidence: mostly right. A teacher should glance at it.",
  low: "Low confidence: probably wrong somewhere. A teacher must review it before a student relies on it.",
};

/**
 * The comparison in words, before any report (Design Plan, "Check before use"): what was found, what
 * the checks say and where the second model disagreed. "The curve was found. 1 check to review."
 */
export function comparison(
  job: Pick<Job, "report" | "crosscheck">,
  title: string,
): string {
  const checks = job.report?.checks ?? [];
  const warn = checks.filter((c) => c.status === "warn").length;
  const fail = checks.filter((c) => c.status === "fail").length;
  const mism = job.crosscheck?.mismatches.length ?? 0;
  const parts = [`Found: ${title}.`];
  if (!warn && !fail && !mism) parts.push("Every check agreed.");
  if (fail) parts.push(`${fail} check${fail === 1 ? "" : "s"} failed.`);
  if (warn) parts.push(`${warn} check${warn === 1 ? "" : "s"} to review.`);
  if (mism)
    parts.push(
      `The second model saw ${mism} thing${mism === 1 ? "" : "s"} differently.`,
    );
  return parts.join(" ");
}
