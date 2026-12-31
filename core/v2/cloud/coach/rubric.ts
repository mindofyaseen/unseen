import type { Concept } from "../catalog";

/**
 * Cloud coach: what a good explanation of each idea says, in points a teacher would listen for.
 * markByWords is the offline marker and a check on what a model says it heard.
 */

export const RUBRIC_CONCEPTS = [
  "cache",
  "queue",
  "load-balancer",
  "database",
  "storage",
  "cdn",
  "region",
  "backup",
  "permissions",
  "function",
  "monitoring",
  "ai-model",
] as const;
export type RubricConcept = (typeof RUBRIC_CONCEPTS)[number];

export interface RubricPoint {
  id: string;
  text: string;
  /** Lower case words or short phrases; any one of them in the answer earns the point. */
  words: string[];
}

export const RUBRIC: Record<RubricConcept, { label: string; points: RubricPoint[] }> = {
  cache: {
    label: "A cache",
    points: [
      { id: "cache-repeat", text: "It keeps answers to questions that are asked again and again.", words: ["same question", "again", "repeat", "already asked", "remember"] },
      { id: "cache-fast", text: "It answers faster than going back to the source.", words: ["fast", "quick", "speed", "wait less"] },
      { id: "cache-load", text: "It takes load off the database behind it.", words: ["load", "database", "less work", "busy"] },
      { id: "cache-stale", text: "Saved answers can grow old and need refreshing.", words: ["old", "stale", "out of date", "refresh", "expire"] },
    ],
  },
  queue: {
    label: "A queue",
    points: [
      { id: "queue-line", text: "It is a waiting line that holds work.", words: ["line", "wait", "hold", "list"] },
      { id: "queue-rush", text: "It soaks up a rush so nothing is dropped.", words: ["rush", "spike", "burst", "lost", "dropped", "many at once"] },
      { id: "queue-pace", text: "Workers take jobs at their own pace.", words: ["own pace", "one by one", "one at a time", "free", "later"] },
      { id: "queue-decouple", text: "The sender does not have to wait for the work to finish.", words: ["does not wait", "doesn't wait", "not wait", "fire and forget", "separate"] },
    ],
  },
  "load-balancer": {
    label: "A load balancer",
    points: [
      { id: "lb-share", text: "It shares visitors between several servers.", words: ["share", "spread", "split", "divide", "between"] },
      { id: "lb-health", text: "It stops sending to a server that is unwell.", words: ["unhealthy", "unwell", "broken", "health", "down", "fails"] },
      { id: "lb-grow", text: "It lets you add servers as visitors grow.", words: ["add servers", "more servers", "grow", "scale"] },
    ],
  },
  database: {
    label: "A database",
    points: [
      { id: "db-remember", text: "It remembers records after the request ends.", words: ["remember", "keep", "save", "store", "record"] },
      { id: "db-find", text: "It finds the right record quickly by asking a question.", words: ["find", "search", "look up", "query"] },
      { id: "db-private", text: "It sits behind a worker and is never open to visitors directly.", words: ["behind", "private", "not public", "worker", "safe"] },
    ],
  },
  storage: {
    label: "File storage",
    points: [
      { id: "st-files", text: "It keeps whole files such as recordings and photos.", words: ["file", "photo", "recording", "audio", "video", "picture"] },
      { id: "st-cheap", text: "It holds a lot for little money.", words: ["cheap", "big", "lots", "a lot", "little money", "huge"] },
      { id: "st-durable", text: "Files are kept safe in several copies.", words: ["safe", "copies", "durable", "lost", "never lose"] },
    ],
  },
  cdn: {
    label: "A content network",
    points: [
      { id: "cdn-near", text: "It keeps copies near visitors everywhere.", words: ["near", "close", "nearby", "everywhere", "around the world"] },
      { id: "cdn-fast", text: "Far away visitors wait less.", words: ["fast", "quick", "wait less", "far"] },
      { id: "cdn-origin", text: "It saves trips back to the original store.", words: ["origin", "original", "fewer trips", "less load", "source"] },
    ],
  },
  region: {
    label: "A region",
    points: [
      { id: "rg-place", text: "A region is a group of data centres in one part of the world.", words: ["part of the world", "place", "country", "area", "data centre", "data center"] },
      { id: "rg-near", text: "Running near users makes them wait less.", words: ["near", "close", "wait less", "fast"] },
      { id: "rg-second", text: "A second region keeps the app up if one goes dark.", words: ["second", "another region", "two regions", "goes down", "dark", "backup"] },
      { id: "rg-law", text: "Some data must stay in a certain country.", words: ["law", "rule", "stay in", "country"] },
    ],
  },
  backup: {
    label: "A backup",
    points: [
      { id: "bk-copy", text: "It is an extra copy kept apart from the original.", words: ["copy", "extra", "duplicate", "apart"] },
      { id: "bk-restore", text: "You can bring data back after a mistake or loss.", words: ["restore", "bring back", "recover", "mistake", "deleted"] },
      { id: "bk-test", text: "A backup only counts when you have tried restoring it.", words: ["test", "try", "practice", "check"] },
    ],
  },
  permissions: {
    label: "Permissions",
    points: [
      { id: "pm-who", text: "They say who may do what.", words: ["who", "allowed", "may", "can do", "access"] },
      { id: "pm-least", text: "Give each part only what it needs.", words: ["only what", "least", "minimum", "no more", "just enough"] },
      { id: "pm-deny", text: "Anything not allowed is refused.", words: ["refuse", "deny", "denied", "blocked", "not allowed"] },
    ],
  },
  function: {
    label: "A function",
    points: [
      { id: "fn-event", text: "It runs only when a request or event arrives.", words: ["when", "request", "event", "trigger", "wakes"] },
      { id: "fn-pay", text: "You pay only while it runs.", words: ["pay", "cost", "free", "money"] },
      { id: "fn-rest", text: "It rests between calls, so the first call can start cold.", words: ["rest", "sleep", "cold", "idle", "stops"] },
      { id: "fn-scale", text: "Many copies run at once in a rush.", words: ["copies", "many at once", "scale", "rush"] },
    ],
  },
  monitoring: {
    label: "Monitoring",
    points: [
      { id: "mo-watch", text: "It watches numbers such as errors and waits.", words: ["watch", "number", "metric", "error", "measure"] },
      { id: "mo-alarm", text: "It raises an alarm when something goes wrong.", words: ["alarm", "alert", "tell", "warn", "notify"] },
      { id: "mo-logs", text: "It keeps logs so you can find out what happened.", words: ["log", "record", "what happened", "history"] },
    ],
  },
  "ai-model": {
    label: "An AI model",
    points: [
      { id: "ai-read", text: "It reads text or pictures and writes an answer.", words: ["read", "write", "answer", "explain", "text"] },
      { id: "ai-check", text: "Its answers must be checked before anyone trusts them.", words: ["check", "wrong", "mistake", "verify", "trust"] },
      { id: "ai-worker", text: "A worker calls it so the keys stay hidden.", words: ["worker", "key", "hidden", "server", "behind"] },
      { id: "ai-cost", text: "Each call costs money, so set a limit.", words: ["cost", "money", "limit", "token", "budget"] },
    ],
  },
};

const FROM_CONCEPT: Partial<Record<Concept, RubricConcept>> = {
  cache: "cache",
  queue: "queue",
  "load-balancer": "load-balancer",
  database: "database",
  storage: "storage",
  cdn: "cdn",
  archive: "backup",
  permissions: "permissions",
  "compute-worker": "function",
  monitoring: "monitoring",
  "ai-model": "ai-model",
};

/** The rubric for a catalog concept, or null when there is none. Region has no catalog concept. */
export function rubricFor(concept: Concept): RubricConcept | null {
  return FROM_CONCEPT[concept] ?? null;
}

const norm = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9']+/g, " ").trim()} `;

/** Point ids whose words appear in the text, matched on whole words. */
export function markByWords(concept: RubricConcept, text: string): string[] {
  const hay = norm(text);
  return RUBRIC[concept].points.filter((p) => p.words.some((w) => hay.includes(norm(w)))).map((p) => p.id);
}
