import { urduToSearch } from "./urdusearch";
import { grade1112 } from "./topics/grade1112";
import { grade910 } from "./topics/grade910";
import { university } from "./topics/university";
import { science } from "./topics/science";
import { LEVELS, SUBJECTS, type LevelId, type SubjectId, type Topic, type TopicSummary } from "./types";

export * from "./types";
export { graph, circuit, shape, network, topic, mark } from "./build";
export type { PracticeSpec, TopicSpec, GraphSpec, CircuitSpec, ShapeSpec, NetworkSpec } from "./build";
export * from "./mastery";
export * from "./exam";
export { hintFor, answerPhrases, givesAnswerAway, practiceById, type Hint, type HintRung } from "./hints";

/** Every topic, built once. Order: level, then the order written in each file. */
export const TOPICS: readonly Topic[] = Object.freeze([...grade910(), ...grade1112(), ...university(), ...science()]);

const BY_ID = new Map(TOPICS.map((t) => [t.id, t]));

/** Topic ids look like "g11-math-hyperbola": lowercase letters, digits and dashes. */
export const TOPIC_ID = /^[a-z][a-z0-9-]{2,63}$/;

export function topicById(id: string): Topic | undefined {
  return BY_ID.get(id);
}

export function summarize(t: Topic): TopicSummary {
  return { id: t.id, level: t.level, subject: t.subject, title: t.title, summary: t.doc.narration?.summary ?? t.title, practiceCount: t.practice.length };
}

export interface CurriculumTree {
  levels: {
    id: LevelId;
    title: string;
    subjects: { id: SubjectId; title: string; topics: TopicSummary[] }[];
  }[];
  topicCount: number;
}

/** Level, then subject, then topic summaries. Subjects with no topics at a level are left out. */
export function curriculumTree(): CurriculumTree {
  return {
    levels: LEVELS.map((l) => ({
      id: l.id,
      title: l.title,
      subjects: SUBJECTS.map((s) => ({
        id: s.id,
        title: s.title,
        topics: TOPICS.filter((t) => t.level === l.id && t.subject === s.id).map(summarize),
      })).filter((s) => s.topics.length > 0),
    })),
    topicCount: TOPICS.length,
  };
}

// ---------------------------------------------------------------- matching spoken requests

const STOP = new Set(
  "i im i'm want wanna would like to study learn learning teach me about the a an of on in for and please open show start lesson topic topics do let lets let's can you some with grade class year level subject".split(" "),
);
const NUMBER_WORDS: Record<string, number> = { nine: 9, ninth: 9, ten: 10, tenth: 10, eleven: 11, eleventh: 11, twelve: 12, twelfth: 12 };

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/'/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

/** Crude stem so "hyperbolas" matches "hyperbola" and "graphs" matches "graph". */
const stem = (w: string) => (w.length > 4 && w.endsWith("es") && !w.endsWith("ses") ? w.slice(0, -2) : w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);

function contentWords(s: string): string[] {
  return norm(s)
    .split(" ")
    .filter((w) => w && !STOP.has(w))
    .map(stem);
}

/** The level a phrase names: a grade number ("grade 11", "11th", "class eleven") or a level word ("a level"). */
export function levelFromPhrase(phrase: string): LevelId | null {
  const p = ` ${norm(phrase)} `;
  const m = p.match(/\b(?:grade|class|year)\s+(\d{1,2}|nine|ninth|ten|tenth|eleven|eleventh|twelve|twelfth)\b/) ?? p.match(/\b(9|10|11|12)(?:th)?\b/);
  if (m) {
    const n = Number(m[1]) || NUMBER_WORDS[m[1]!];
    const level = LEVELS.find((l) => l.grades.includes(n!));
    if (level) return level.id;
  }
  for (const l of LEVELS) if (l.words.some((w) => p.includes(` ${w} `))) return l.id;
  return null;
}

export function subjectFromPhrase(phrase: string): SubjectId | null {
  const p = ` ${norm(phrase)} `;
  for (const s of SUBJECTS) if (s.words.some((w) => p.includes(` ${w} `))) return s.id;
  return null;
}

export interface TopicMatch {
  topic: Topic;
  score: number;
}

/**
 * Match a spoken or typed request ("I want to study grade 11 math hyperbola") to topics.
 * A topic must share at least one content word with its title or aliases; the level and subject
 * the phrase names then break ties. Returns the best matches first, at most `limit`.
 */
export function matchTopics(query: string, limit = 5): TopicMatch[] {
  const q = norm(urduToSearch(query)).slice(0, 300);
  if (!q) return [];
  const level = levelFromPhrase(q);
  const subject = subjectFromPhrase(q);
  const subjectWords = new Set(SUBJECTS.flatMap((s) => s.words.flatMap((w) => norm(w).split(" "))).map(stem));
  const levelWords = new Set(LEVELS.flatMap((l) => l.words.flatMap((w) => norm(w).split(" "))).map(stem));
  const words = contentWords(q).filter((w) => !subjectWords.has(w) && !levelWords.has(w) && !/^\d+(th)?$/.test(w) && !(w in NUMBER_WORDS));
  if (words.length === 0) return [];
  const qWords = new Set(words);
  const out: TopicMatch[] = [];
  for (const t of TOPICS) {
    let score = 0;
    for (const phrase of [t.title, ...t.aliases]) {
      const n = norm(phrase);
      if (n.length > 3 && ` ${q} `.includes(` ${n} `)) score = Math.max(score, 10 + n.split(" ").length);
      const pw = contentWords(phrase);
      const hits = pw.filter((w) => qWords.has(w)).length;
      if (hits > 0) score = Math.max(score, 4 * hits + (hits === pw.length ? 2 : 0));
    }
    if (score === 0) continue;
    if (level) score += t.level === level ? 3 : -2;
    if (subject) score += t.subject === subject ? 2 : -1;
    if (score > 0) out.push({ topic: t, score });
  }
  return out.sort((a, b) => b.score - a.score || a.topic.id.localeCompare(b.topic.id)).slice(0, limit);
}

/** The single best topic for a request, or null when nothing matches well. */
export function matchTopic(query: string): Topic | null {
  return matchTopics(query, 1)[0]?.topic ?? null;
}
export { URDU_TERMS, urduToSearch } from "./urdusearch";
export { PAGE_LIMITS, PageBlock, PageReading, buildPageLesson, diagramHint, type LessonStep, type PageLesson } from "./page";
export { BOOK_LIMITS, bookProgress, bookToHtml, bookToText, parsePageRange, runQueue, type Book, type BookPage } from "./book";
