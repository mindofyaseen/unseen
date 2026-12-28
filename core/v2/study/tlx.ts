/**
 * NASA-TLX recorder (Unseen 2.0, item 5.2), the Raw TLX form: six scales from 0 to 100 in steps of 5,
 * averaged with no weighting (Hart 2006, "NASA-TLX; 20 years later"). Performance runs from 0 "perfect"
 * to 100 "failure", as in the original form. Zero personal data: a session is a random code, there
 * are no names, ages or schools, and nothing leaves the device unless the researcher exports it.
 * Until real sessions are recorded, every study number is "pending".
 */
export const TLX_SCALES = [
  { id: "mental", name: "Mental demand", question: "How mentally demanding was the task?", low: "Very low", high: "Very high" },
  { id: "physical", name: "Physical demand", question: "How physically demanding was the task?", low: "Very low", high: "Very high" },
  { id: "temporal", name: "Temporal demand", question: "How hurried or rushed was the pace of the task?", low: "Very low", high: "Very high" },
  { id: "performance", name: "Performance", question: "How successful were you in doing what you were asked to do?", low: "Perfect", high: "Failure" },
  { id: "effort", name: "Effort", question: "How hard did you have to work to reach your level of performance?", low: "Very low", high: "Very high" },
  { id: "frustration", name: "Frustration", question: "How insecure, discouraged, irritated, stressed and annoyed were you?", low: "Very low", high: "Very high" },
] as const;

export type TlxScale = (typeof TLX_SCALES)[number]["id"];
export type TlxRatings = Record<TlxScale, number>;

export interface TlxSession {
  /** Random, not linked to a person. */
  code: string;
  /** What was tried, for example "layers on" or "layers off". */
  condition: string;
  /** Which task, for example "find the vertex". */
  task: string;
  ratings: TlxRatings;
  rawTlx: number;
  /** Day only, so a time cannot point to a person. */
  date: string;
}

export const snap = (v: number) => Math.max(0, Math.min(100, Math.round(v / 5) * 5));

export function rawTlx(r: TlxRatings): number {
  const vals = TLX_SCALES.map((s) => snap(r[s.id]));
  return Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
}

const CODE = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function sessionCode(random: () => number = Math.random): string {
  return Array.from({ length: 6 }, () => CODE[Math.floor(random() * CODE.length)]).join("");
}

/** Free text fields allow only short plain words: no emails, phone numbers or long notes. */
export function cleanLabel(text: string): string | null {
  const t = text.trim().replace(/\s+/g, " ").slice(0, 40);
  if (!t) return null;
  if (/@|\d{5,}|https?:/i.test(t)) return null;
  return t;
}

export function makeSession(input: { condition: string; task: string; ratings: TlxRatings }, today = new Date()): TlxSession | { error: string } {
  const condition = cleanLabel(input.condition);
  const task = cleanLabel(input.task);
  if (!condition || !task) return { error: "Name the condition and the task in a few plain words, with no names, emails or numbers." };
  const ratings = Object.fromEntries(TLX_SCALES.map((s) => [s.id, snap(input.ratings[s.id] ?? 50)])) as TlxRatings;
  return { code: sessionCode(), condition, task, ratings, rawTlx: rawTlx(ratings), date: today.toISOString().slice(0, 10) };
}

export function sessionsCsv(list: readonly TlxSession[]): string {
  const head = ["code", "date", "condition", "task", ...TLX_SCALES.map((s) => s.id), "raw_tlx"];
  const cell = (v: string | number) => (/[",\r\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  return [head.join(","), ...list.map((x) => [x.code, x.date, x.condition, x.task, ...TLX_SCALES.map((s) => x.ratings[s.id]), x.rawTlx].map(cell).join(","))].join("\r\n") + "\r\n";
}

/** Mean Raw TLX by condition, or "pending" when no session is recorded. */
export function summary(list: readonly TlxSession[]): { condition: string; sessions: number; meanRawTlx: number }[] | "pending" {
  if (!list.length) return "pending";
  const by = new Map<string, number[]>();
  for (const x of list) by.set(x.condition, [...(by.get(x.condition) ?? []), x.rawTlx]);
  return [...by].map(([condition, v]) => ({ condition, sessions: v.length, meanRawTlx: Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 }));
}
