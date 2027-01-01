import { useCallback, useRef, useState, useSyncExternalStore } from "react";
import { emptyGraph, loadProgress, newProgress, resolveNode, roleOf, validateGraph, type CloudGraph, type Concept, type Progress } from "@/core/v2/cloud";
import {
  coachFacts,
  holeOut,
  isRestored,
  markByWords,
  missingWords,
  missionById,
  pointFirst,
  pointFirstWords,
  RUBRIC,
  rubricFor,
  type Mission,
  type PointFirst,
  type RubricConcept,
} from "@/core/v2/cloud/coach";
import { partName } from "../cloud/plan";
import type { Turn } from "./api";
import { useFastListener } from "./fastListener";

export const STUDIO_STORAGE_KEY = "unseen.v2.cloud.studio";
/** How many turns the coach remembers. */
export const MAX_TURNS = 6;
export const WHOLE_WORDS = "You found the missing part. Your plan is whole again.";

export type Rung = 0 | 1 | 2 | 3;

export interface StudioState {
  missionId: string | null;
  title: string;
  graph: CloudGraph;
  /** The whole plan the hole was cut from, or null when there is none. */
  full: CloudGraph | null;
  holes: Concept[];
  missing: string[];
  rung: Rung;
  /** True once the hole has been filled and said, so it is said only once. */
  whole: boolean;
  /** The open challenge and the plan before it began. The challenge is found again from that plan. */
  challenge: { id: string; before: CloudGraph } | null;
  history: Turn[];
  progress: Progress;
}

export type OpenPlan = { missionId: string | null; title: string; graph: CloudGraph; full: CloudGraph | null; holes: Concept[]; missing: string[] };

export type StudioAction =
  | { kind: "open"; plan: OpenPlan }
  | { kind: "setGraph"; graph: CloudGraph }
  | { kind: "setProgress"; progress: Progress }
  | { kind: "hint" }
  | { kind: "turns"; turns: Turn[] }
  | { kind: "challenge"; challenge: StudioState["challenge"] };

export const newStudio = (): StudioState => ({
  missionId: null,
  title: "",
  graph: emptyGraph(),
  full: null,
  holes: [],
  missing: [],
  rung: 0,
  whole: false,
  challenge: null,
  history: [],
  progress: newProgress(),
});

/** A mission opened on this device, with its hole cut out. No network is needed. */
export function missionPlan(m: Mission): OpenPlan {
  const { half, removed } = holeOut(m.plan, m.holes);
  return { missionId: m.id, title: m.title, graph: half, full: m.plan, holes: m.holes, missing: missingWords(removed) };
}

/** The words said when a mission opens. */
export const missionWords = (m: Mission, missing: string[]) => `${m.title}. ${m.story} Your plan is missing ${missing.join(" and ")}. Find it and add it.`;

/** The plan in a few short sentences: the coach's own facts, cut at a sentence near the limit. */
export function planWords(g: CloudGraph, max = 500): string {
  if (!g.nodes.length) return "Your plan is empty. Choose a mission or add a part.";
  const facts = coachFacts(g).replace(/\s+/g, " ").trim();
  const count = `Your plan has ${g.nodes.length} ${g.nodes.length === 1 ? "part" : "parts"}.`;
  if (facts.length <= max) return `${count} ${facts}`;
  const cut = facts.slice(0, max);
  const end = cut.lastIndexOf(". ");
  return `${count} ${end > 0 ? cut.slice(0, end + 1) : cut} Ask your coach for more.`;
}

/** The ideas in a plan that have a rubric, once each and in plan order. */
export function teachable(g: CloudGraph): { concept: Concept; rubric: RubricConcept }[] {
  const out: { concept: Concept; rubric: RubricConcept }[] = [];
  for (const n of g.nodes) {
    const role = roleOf(n);
    if (!role || role === "visitor") continue;
    const rubric = rubricFor(role);
    if (rubric && !out.some((x) => x.rubric === rubric)) out.push({ concept: role, rubric });
  }
  return out;
}

/** The offline verdict: which points the words cover, and the first point still to add. */
export function wordsVerdict(rubric: RubricConcept, text: string): string {
  const points = RUBRIC[rubric].points;
  const shown = markByWords(rubric, text);
  const next = points.find((p) => !shown.includes(p.id));
  return next ? `You said ${shown.length} of ${points.length} points. Add this: ${next.text}` : `You said all ${points.length} points. Well explained.`;
}

/** Every name a part of the plan goes by, so Point first never cuts one in half. */
export function partNames(g: CloudGraph): string[] {
  const out = new Set<string>();
  for (const n of g.nodes) {
    out.add(partName(n));
    if (n.label) out.add(n.label);
    const r = resolveNode(n);
    if (r) out.add(r.kind === "service" ? r.service.name : r.actor.name);
  }
  return [...out];
}

/**
 * A long message in Point first mode: the core now and the rest for Say more. A core from the
 * coach's server wins; the whole answer is then the rest. With the mode off the whole message is said.
 */
export function splitLong(text: string, fast: boolean, names: readonly string[], core?: string): PointFirst {
  if (!fast) return { core: text, rest: "" };
  if (core?.trim()) return { core: core.trim(), rest: text };
  return pointFirst(text, names);
}

/** The pure heart of the studio. Filling the hole marks the plan whole, once. */
export function studioReducer(st: StudioState, a: StudioAction): StudioState {
  switch (a.kind) {
    case "open":
      return { ...st, ...a.plan, rung: 0, whole: false, challenge: null, history: [] };
    case "setGraph": {
      const whole = st.whole || (!!st.full && st.holes.length > 0 && isRestored(a.graph, st.full, st.holes));
      return { ...st, graph: a.graph, whole };
    }
    case "setProgress":
      return { ...st, progress: a.progress };
    case "hint":
      return { ...st, rung: Math.min(3, st.rung + 1) as Rung };
    case "turns":
      return { ...st, history: [...st.history, ...a.turns.filter((t) => t.text)].slice(-MAX_TURNS) };
    case "challenge":
      return { ...st, challenge: a.challenge };
  }
}

export const saveStudio = (st: StudioState): string => JSON.stringify(st);

const graphOr = (raw: unknown): CloudGraph | null => {
  const g = validateGraph(raw);
  return g.ok ? g.graph : null;
};
const strings = (raw: unknown): string[] => (Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : []);

/** Reads a saved studio. Any broken part starts fresh rather than throwing. */
export function loadStudio(json: string | null): StudioState {
  const fresh = newStudio();
  if (!json) return fresh;
  try {
    const raw = JSON.parse(json) as Partial<Record<keyof StudioState, unknown>>;
    const missionId = typeof raw.missionId === "string" && missionById(raw.missionId) ? raw.missionId : null;
    const rung = [0, 1, 2, 3].includes(raw.rung as number) ? (raw.rung as Rung) : 0;
    const ch = raw.challenge as { id?: unknown; before?: unknown } | null | undefined;
    const before = ch ? graphOr(ch.before) : null;
    const history = (Array.isArray(raw.history) ? raw.history : [])
      .filter((t): t is Turn => !!t && (t.role === "student" || t.role === "coach") && typeof t.text === "string")
      .slice(-MAX_TURNS);
    return {
      missionId,
      title: typeof raw.title === "string" ? raw.title : "",
      graph: graphOr(raw.graph) ?? emptyGraph(),
      full: graphOr(raw.full),
      holes: strings(raw.holes) as Concept[],
      missing: strings(raw.missing),
      rung,
      whole: raw.whole === true,
      challenge: ch && typeof ch.id === "string" && before ? { id: ch.id, before } : null,
      history,
      progress: loadProgress(JSON.stringify(raw.progress ?? null)),
    };
  } catch {
    return fresh;
  }
}

// One shared copy, saved in local storage. The server and the first render see a fresh studio.
const EMPTY = newStudio();
let cache: StudioState | null = null;
const listeners = new Set<() => void>();
const local = () => (typeof window === "undefined" ? null : window.localStorage);

function current(): StudioState {
  if (!cache) cache = loadStudio(local()?.getItem(STUDIO_STORAGE_KEY) ?? null);
  return cache;
}

function dispatch(a: StudioAction) {
  cache = studioReducer(current(), a);
  try {
    local()?.setItem(STUDIO_STORAGE_KEY, saveStudio(cache));
  } catch {
    // Storage may be full or blocked. The studio still works for this visit.
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}

/** The studio state, its actions and one polite message for every change. */
export function useStudio() {
  const state = useSyncExternalStore(subscribe, current, () => EMPTY);
  const [said, setSaid] = useState("");
  // Set when the hole was just filled: the next message carries the good news, so it is never lost.
  const wholeNews = useRef(false);
  const timer = useRef(0);
  const pending = useRef("");
  const say = useCallback((text: string) => {
    const news = wholeNews.current;
    wholeNews.current = false;
    const all = news ? `${text} ${WHOLE_WORDS}`.trim() : text;
    if (!all) return;
    // Words said close together are joined, so none is lost before a screen reader hears it.
    pending.current = pending.current ? `${pending.current} ${all}` : all;
    // The same words twice in a row are still announced: clear first, then say.
    setSaid("");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      setSaid(pending.current);
      pending.current = "";
    }, 30);
  }, []);
  const setGraph = useCallback(
    (graph: CloudGraph) => {
      const was = current().whole;
      dispatch({ kind: "setGraph", graph });
      if (was || !current().whole) return;
      wholeNews.current = true;
      // A panel usually says what changed at once. If none does, say the news alone.
      window.setTimeout(() => {
        if (wholeNews.current) say("");
      }, 0);
    },
    [say],
  );
  const setProgress = useCallback((progress: Progress) => dispatch({ kind: "setProgress", progress }), []);
  const open = useCallback((plan: OpenPlan) => dispatch({ kind: "open", plan }), []);
  const hint = useCallback((): Rung => {
    dispatch({ kind: "hint" });
    return current().rung;
  }, []);
  const remember = useCallback((turns: Turn[]) => dispatch({ kind: "turns", turns }), []);
  const setChallenge = useCallback((challenge: StudioState["challenge"]) => dispatch({ kind: "challenge", challenge }), []);
  const [fast, setFast] = useFastListener();
  // The rest of the last long message, said when the student presses Say more.
  const [more, setMore] = useState("");
  const sayLong = useCallback(
    (text: string, core?: string) => {
      const p = splitLong(text, fast, partNames(current().graph), core);
      setMore(p.rest);
      say(pointFirstWords(p));
    },
    [fast, say],
  );
  const sayMore = useCallback(() => {
    if (!more) return say("There is nothing more to say yet.");
    say(more);
    setMore("");
  }, [more, say]);
  return { ...state, said, say, sayLong, sayMore, more, fast, setFast, setGraph, setProgress, open, hint, remember, setChallenge };
}

export type Studio = ReturnType<typeof useStudio>;
