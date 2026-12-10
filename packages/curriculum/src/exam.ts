import { topicById } from "./index";
import type { Topic } from "./types";

/**
 * Accessible tests (product review idea H). A teacher builds a short timed test from curriculum
 * practice tasks. The student answers by sound, keyboard or voice, the server grades every answer
 * with the engine, and extra time is built in: a test has a base time and an extra time share that
 * every student gets (50 percent by default, the common exam accommodation for blind students).
 *
 * These helpers are pure so the rules can be tested without a database.
 */

export const EXAM_LIMITS = {
  /** Most tasks in one test. */
  maxItems: 20,
  /** Longest base time in minutes. */
  maxMinutes: 180,
  /** Largest extra time share in percent (200 means triple time). */
  maxExtraPct: 200,
  /** Default extra time share in percent. */
  defaultExtraPct: 50,
  /** An answer sent this many seconds after the deadline still counts (slow networks, speech). */
  graceSec: 30,
} as const;

/** Practice ids look like "<topic id>-p<n>". */
const PRACTICE_ID = /^([a-z][a-z0-9-]{2,63})-p[1-9]$/;

export interface ExamItem {
  topicId: string;
  practiceId: string;
  /** The topic title, so the student hears where the task comes from. */
  title: string;
  prompt: string;
}

export function topicOfPractice(practiceId: string): Topic | undefined {
  const m = PRACTICE_ID.exec(practiceId);
  const topic = m ? topicById(m[1]!) : undefined;
  return topic?.practice.some((p) => p.id === practiceId) ? topic : undefined;
}

/** The tasks of a test in order, or null when an id is unknown, repeated or the list is too long. */
export function examItems(practiceIds: readonly string[]): ExamItem[] | null {
  if (practiceIds.length < 1 || practiceIds.length > EXAM_LIMITS.maxItems) return null;
  if (new Set(practiceIds).size !== practiceIds.length) return null;
  const out: ExamItem[] = [];
  for (const id of practiceIds) {
    const topic = topicOfPractice(id);
    const practice = topic?.practice.find((p) => p.id === id);
    if (!topic || !practice) return null;
    out.push({ topicId: topic.id, practiceId: id, title: topic.title, prompt: practice.task.prompt });
  }
  return out;
}

/** When the student's time ends: the base time plus the extra time share. */
export function examDeadline(startedAt: Date, minutes: number, extraPct: number): Date {
  return new Date(startedAt.getTime() + Math.round(minutes * (1 + extraPct / 100) * 60_000));
}

/** Whether an answer sent at `now` still counts. */
export function withinTime(now: Date, deadline: Date): boolean {
  return now.getTime() <= deadline.getTime() + EXAM_LIMITS.graceSec * 1000;
}

/** "12 minutes left", "1 minute and 30 seconds left", "45 seconds left" or "Time is up." */
export function spokenTimeLeft(ms: number): string {
  if (ms <= 0) return "Time is up.";
  const total = Math.ceil(ms / 1000);
  const m = Math.floor(total / 60);
  const s = total % 60;
  const min = m === 1 ? "1 minute" : `${m} minutes`;
  const sec = s === 1 ? "1 second" : `${s} seconds`;
  if (m === 0) return `${sec} left.`;
  if (m >= 5 || s === 0) return `${min} left.`;
  return `${min} and ${sec} left.`;
}

export interface ExamSummary {
  answered: number;
  of: number;
  /** Mean score over every task; an unanswered task counts as 0. */
  score: number;
  /** Spoken result for the student. */
  say: string;
}

export function examSummary(practiceIds: readonly string[], scores: Readonly<Record<string, number>>): ExamSummary {
  const of = practiceIds.length;
  const answered = practiceIds.filter((id) => scores[id] !== undefined).length;
  const score = of === 0 ? 0 : Math.round(practiceIds.reduce((sum, id) => sum + (scores[id] ?? 0), 0) / of);
  const say = `You answered ${answered} of ${of} ${of === 1 ? "task" : "tasks"}. Your score is ${score} out of 100.`;
  return { answered, of, score, say };
}
