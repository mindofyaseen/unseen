import type { Topic } from "./types";

/**
 * Mastery (F40, ADR-026): Study, then Practice, then Master.
 *
 * Pure functions over a small record per practice task, so the browser store, the server and the
 * teacher view all reach the same stage from the same numbers. A task counts toward mastery only
 * with a score of MASTERY_SCORE or more on an attempt made without hints: a hint teaches, but the
 * student shows mastery alone. Scores always come from the engine's grader, never from a model.
 */

export const MASTERY_SCORE = 80;

export type Stage = "new" | "studied" | "practising" | "mastered";

export interface PracticeRecord {
  /** Best score on any attempt, 0 to 100. */
  best: number;
  /** Best score on an attempt made without any hint, 0 to 100. */
  bestUnaided: number;
  attempts: number;
  /** Hints asked for, over every attempt. */
  hints: number;
}

export interface TopicProgress {
  studied: boolean;
  /** Keyed by practice id, for example "g11-math-hyperbola-p1". */
  practice: Record<string, PracticeRecord>;
}

export const emptyProgress = (): TopicProgress => ({ studied: false, practice: {} });

const clampScore = (n: number) => Math.max(0, Math.min(100, Math.round(Number.isFinite(n) ? n : 0)));

/** A new progress with one graded attempt added. The input is not changed. */
export function recordAttempt(progress: TopicProgress, practiceId: string, score: number, hintsUsed: number): TopicProgress {
  const s = clampScore(score);
  const h = Math.max(0, Math.floor(Number.isFinite(hintsUsed) ? hintsUsed : 0));
  const old = progress.practice[practiceId] ?? { best: 0, bestUnaided: 0, attempts: 0, hints: 0 };
  const next: PracticeRecord = {
    best: Math.max(old.best, s),
    bestUnaided: h === 0 ? Math.max(old.bestUnaided, s) : old.bestUnaided,
    attempts: old.attempts + 1,
    hints: old.hints + h,
  };
  return { ...progress, practice: { ...progress.practice, [practiceId]: next } };
}

export const markStudied = (progress: TopicProgress): TopicProgress => ({ ...progress, studied: true });

export const isMastered = (r: PracticeRecord | undefined) => (r?.bestUnaided ?? 0) >= MASTERY_SCORE;

export function stageOf(topic: Pick<Topic, "practice"> | { practice: readonly { id: string }[] }, progress: TopicProgress | undefined): Stage {
  if (!progress) return "new";
  if (topic.practice.every((p) => isMastered(progress.practice[p.id]))) return "mastered";
  if (topic.practice.some((p) => (progress.practice[p.id]?.attempts ?? 0) > 0)) return "practising";
  return progress.studied ? "studied" : "new";
}

export type NextStep = { kind: "study" } | { kind: "practice"; practiceId: string; index: number } | { kind: "done" };

/** What to do next: study first, then the first task not yet mastered, in order. */
export function nextStep(topic: { practice: readonly { id: string }[] }, progress: TopicProgress | undefined): NextStep {
  const p = progress ?? emptyProgress();
  const attempted = topic.practice.some((t) => (p.practice[t.id]?.attempts ?? 0) > 0);
  if (!p.studied && !attempted) return { kind: "study" };
  const index = topic.practice.findIndex((t) => !isMastered(p.practice[t.id]));
  if (index < 0) return { kind: "done" };
  return { kind: "practice", practiceId: topic.practice[index]!.id, index };
}

/** One spoken line for the student: where they are and what comes next. */
export function speakProgress(topic: { title: string; practice: readonly { id: string }[] }, progress: TopicProgress | undefined): string {
  const step = nextStep(topic, progress);
  const done = topic.practice.filter((t) => isMastered(progress?.practice[t.id])).length;
  const of = `${done} of ${topic.practice.length} practice tasks mastered.`;
  switch (step.kind) {
    case "study":
      return `${topic.title}: not started. Start with the study script.`;
    case "practice":
      return `${topic.title}: ${of} Next: practice task ${step.index + 1}.`;
    case "done":
      return `${topic.title}: mastered. Every practice task scored ${MASTERY_SCORE} or more without hints.`;
  }
}

// ---------------------------------------------------------------- browser store

/** The part of the Web Storage API the store needs, so tests can pass a plain object. */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** The localStorage key the progress store uses, so a page can listen for changes from other tabs. */
export const PROGRESS_KEY = "unseen.progress.v1";
const STORE_KEY = PROGRESS_KEY;

export interface ProgressStore {
  get(topicId: string): TopicProgress;
  all(): Record<string, TopicProgress>;
  studied(topicId: string): TopicProgress;
  attempt(topicId: string, practiceId: string, score: number, hintsUsed: number): TopicProgress;
  /** Forget everything this browser holds about the student's progress. */
  clear(): void;
}

function isRecord(v: unknown): v is PracticeRecord {
  const r = v as PracticeRecord;
  return !!r && [r.best, r.bestUnaided, r.attempts, r.hints].every((n) => typeof n === "number" && Number.isFinite(n) && n >= 0);
}

/**
 * Progress kept in the browser only (localStorage), the default for every student: nothing leaves
 * the device unless the student joins a teacher's class. Bad or old data is dropped, never thrown.
 */
export function createProgressStore(storage: KeyValueStorage): ProgressStore {
  const read = (): Record<string, TopicProgress> => {
    try {
      const raw = JSON.parse(storage.getItem(STORE_KEY) ?? "{}") as Record<string, unknown>;
      const out: Record<string, TopicProgress> = {};
      for (const [id, v] of Object.entries(raw ?? {})) {
        const t = v as TopicProgress;
        if (!t || typeof t !== "object" || typeof t.practice !== "object" || t.practice === null) continue;
        const practice = Object.fromEntries(Object.entries(t.practice).filter(([, r]) => isRecord(r)));
        out[id] = { studied: t.studied === true, practice: practice as Record<string, PracticeRecord> };
      }
      return out;
    } catch {
      return {};
    }
  };
  const write = (all: Record<string, TopicProgress>) => {
    try {
      storage.setItem(STORE_KEY, JSON.stringify(all));
    } catch {
      // Storage full or blocked (private mode): progress lives for this page only.
    }
  };
  const update = (topicId: string, change: (p: TopicProgress) => TopicProgress) => {
    const all = read();
    const next = change(all[topicId] ?? emptyProgress());
    all[topicId] = next;
    write(all);
    return next;
  };
  return {
    get: (topicId) => read()[topicId] ?? emptyProgress(),
    all: read,
    studied: (topicId) => update(topicId, markStudied),
    attempt: (topicId, practiceId, score, hintsUsed) => update(topicId, (p) => recordAttempt(p, practiceId, score, hintsUsed)),
    clear: () => storage.removeItem(STORE_KEY),
  };
}
