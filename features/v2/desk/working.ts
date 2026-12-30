import type { Verdict } from "@/core/v2/scratchpad";

/** What the student sends back: the homework title, each step with its check, and the time it was sent. */
export interface WorkingInput {
  title: string;
  /** The step texts in order. */
  steps: string[];
  /** One check per step, from the scratchpad check against the step before it. Step 1 has none (null). */
  checks: (Verdict | null)[];
  at: Date;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The words for one check, in the plain text a teacher reads. */
export function checkWords(verdict: Verdict | null, n: number): string | null {
  if (verdict === null || n < 2) return null;
  if (verdict === "consistent") return `follows from step ${n - 1}`;
  if (verdict === "inconsistent") return "does not follow";
  return "cannot tell";
}

/** A time such as "09:05, 3 Jan 2027", in local time. */
export function stamp(at: Date): string {
  const two = (v: number) => String(v).padStart(2, "0");
  return `${two(at.getHours())}:${two(at.getMinutes())}, ${at.getDate()} ${MONTHS[at.getMonth()]} ${at.getFullYear()}`;
}

/** The working as plain text, ready to paste in WhatsApp or save as a .txt file. */
export function workingText({ title, steps, checks, at }: WorkingInput): string {
  const lines = [`Homework: ${title}`];
  steps.forEach((text, i) => {
    const words = checkWords(checks[i] ?? null, i + 1);
    lines.push(words ? `Step ${i + 1}: ${text} (${words})` : `Step ${i + 1}: ${text}`);
  });
  lines.push(`Sent from Unseen at ${stamp(at)}`);
  return lines.join("\n");
}

/** A safe file name for the download, from the homework title. */
export function fileName(title: string): string {
  const base = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  return `${base || "homework"}-working.txt`;
}
