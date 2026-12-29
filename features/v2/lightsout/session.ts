/**
 * Lights Out: a sighted visitor spends two minutes in a blind student's place. This is the pure
 * session reducer. It holds no timers of its own: the page sends "tick" with the current time.
 * Nothing here is stored on a server.
 */

export type TaskId = "curve" | "cloud" | "reading";
export type Phase = "intro" | "dark" | "end";
export type Ending = "solved" | "stopped" | "gave-up" | "time";

/** Two minutes in the dark. */
export const LIMIT_MS = 120_000;

export const WARN_MINUTE = "One minute left. There is no rush. Keep listening.";
export const WARN_TEN = "Ten seconds left. The lights will come back on soon.";
export const TIME_UP = "Time is up. The lights are coming back on.";

export interface Session {
  phase: Phase;
  task: TaskId | null;
  startedAt: number;
  elapsedMs: number;
  /** Wrong answers and steps that did not pass. */
  tries: number;
  ending: Ending | null;
  warnedMinute: boolean;
  warnedTen: boolean;
  /** What the page should say now, and a counter so the same words can be said twice. */
  say: string;
  sayId: number;
}

export type SessionAction =
  | { type: "start"; task: TaskId; at: number }
  | { type: "tick"; at: number }
  | { type: "wrong"; at: number }
  | { type: "solve"; at: number }
  | { type: "stop"; at: number }
  | { type: "give-up"; at: number }
  | { type: "again" };

export const initialSession = (): Session => ({
  phase: "intro",
  task: null,
  startedAt: 0,
  elapsedMs: 0,
  tries: 0,
  ending: null,
  warnedMinute: false,
  warnedTen: false,
  say: "",
  sayId: 0,
});

const speak = (s: Session, text: string): Session => ({ ...s, say: text, sayId: s.sayId + 1 });

const elapsed = (s: Session, at: number) => Math.min(LIMIT_MS, Math.max(0, at - s.startedAt));

function finish(s: Session, at: number, ending: Ending, words: string): Session {
  return speak({ ...s, phase: "end", ending, elapsedMs: elapsed(s, at) }, words);
}

export function sessionReducer(s: Session, a: SessionAction): Session {
  if (a.type === "again") return { ...initialSession(), sayId: s.sayId };
  if (a.type === "start") {
    return { ...initialSession(), phase: "dark", task: a.task, startedAt: a.at, sayId: s.sayId };
  }
  // Everything else only means something while the lights are off.
  if (s.phase !== "dark") return s;
  switch (a.type) {
    case "tick": {
      const ms = elapsed(s, a.at);
      const left = LIMIT_MS - ms;
      if (left <= 0) return finish(s, a.at, "time", TIME_UP);
      let next: Session = { ...s, elapsedMs: ms };
      if (left <= 10_000 && !s.warnedTen) next = speak({ ...next, warnedTen: true, warnedMinute: true }, WARN_TEN);
      else if (left <= 60_000 && !s.warnedMinute) next = speak({ ...next, warnedMinute: true }, WARN_MINUTE);
      return next;
    }
    case "wrong":
      return { ...s, tries: s.tries + 1, elapsedMs: elapsed(s, a.at) };
    case "solve":
      return finish(s, a.at, "solved", "Solved. The lights are coming back on.");
    case "stop":
      return finish(s, a.at, "stopped", "Stopped. The lights are back on.");
    case "give-up":
      return finish(s, a.at, "gave-up", "You gave up. That is fine. The lights are back on.");
  }
}

/** Seconds left, for the spoken "time left" button. */
export const secondsLeft = (s: Session) => Math.max(0, Math.ceil((LIMIT_MS - s.elapsedMs) / 1000));

/** A plain spoken duration: "1 minute 5 seconds", "40 seconds". */
export function spokenDuration(ms: number): string {
  const total = Math.round(ms / 1000);
  const m = Math.floor(total / 60);
  const sec = total % 60;
  const part = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
  if (!m) return part(sec, "second");
  return sec ? `${part(m, "minute")} ${part(sec, "second")}` : part(m, "minute");
}

/** Best solved times per task, kept only in this browser. */
export type Best = Partial<Record<TaskId, number>>;

export function parseBest(json: string | null): Best {
  if (!json) return {};
  try {
    const raw: unknown = JSON.parse(json);
    if (!raw || typeof raw !== "object") return {};
    const out: Best = {};
    for (const k of ["curve", "cloud", "reading"] as const) {
      const v = (raw as Record<string, unknown>)[k];
      if (typeof v === "number" && Number.isFinite(v) && v >= 0) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

/** Records a solved time when it beats the old best. Returns the same object when nothing changed. */
export function recordBest(best: Best, s: Session): Best {
  if (s.ending !== "solved" || !s.task) return best;
  const old = best[s.task];
  return old === undefined || s.elapsedMs < old ? { ...best, [s.task]: s.elapsedMs } : best;
}
