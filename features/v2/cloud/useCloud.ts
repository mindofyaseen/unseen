import { useCallback, useState, useSyncExternalStore } from "react";
import { emptyGraph, isUnlocked, LEVELS, loadProgress, newProgress, validateGraph, type CloudGraph, type Level, type Progress } from "@/core/v2/cloud";

/** The props every playground panel takes, so panels written by different people fit the same page. */
export type PanelProps = {
  graph: CloudGraph;
  setGraph(g: CloudGraph): void;
  say(text: string): void;
  progress: Progress;
  setProgress(p: Progress): void;
};

export const CLOUD_STORAGE_KEY = "unseen.v2.cloud";
/** How many spoken messages the page keeps for its history. */
export const MAX_MESSAGES = 20;

export interface CloudState {
  graph: CloudGraph;
  progress: Progress;
  level: Level;
  messages: string[];
}

export type CloudAction =
  | { kind: "setGraph"; graph: CloudGraph }
  | { kind: "setProgress"; progress: Progress }
  | { kind: "setLevel"; level: Level }
  | { kind: "say"; text: string }
  | { kind: "reset" };

export const newCloud = (): CloudState => ({ graph: emptyGraph(), progress: newProgress(), level: 0, messages: [] });

/** Why a level is closed, in words a student can act on. Empty when it is open. */
export function lockedReason(p: Progress, level: Level): string {
  if (isUnlocked(p, level)) return "";
  const l = LEVELS.find((x) => x.level === level)!;
  return `Level ${level} is locked. ${l.unlock}`;
}

/** The pure heart of the playground. A locked level is refused and the reason is said instead. */
export function cloudReducer(st: CloudState, a: CloudAction): CloudState {
  switch (a.kind) {
    case "setGraph":
      return { ...st, graph: a.graph };
    case "setProgress":
      return { ...st, progress: a.progress };
    case "setLevel": {
      const why = lockedReason(st.progress, a.level);
      return why ? cloudReducer(st, { kind: "say", text: why }) : { ...st, level: a.level };
    }
    case "say":
      return a.text ? { ...st, messages: [...st.messages, a.text].slice(-MAX_MESSAGES) } : st;
    case "reset":
      return newCloud();
  }
}

/** Saves the plan, the progress and the open level. Messages are not kept. */
export const saveCloud = (st: CloudState): string => JSON.stringify({ graph: st.graph, progress: st.progress, level: st.level });

/** Reads a saved playground. Any broken part starts fresh rather than throwing. */
export function loadCloud(json: string | null): CloudState {
  if (!json) return newCloud();
  try {
    const raw = JSON.parse(json) as { graph?: unknown; progress?: unknown; level?: unknown };
    const g = validateGraph(raw.graph);
    const progress = loadProgress(JSON.stringify(raw.progress ?? null));
    const lvl = LEVELS.some((l) => l.level === raw.level) ? (raw.level as Level) : 0;
    return { graph: g.ok ? g.graph : emptyGraph(), progress, level: isUnlocked(progress, lvl) ? lvl : 0, messages: [] };
  } catch {
    return newCloud();
  }
}

// One shared copy, saved in local storage. The server and the first render see a fresh playground.
const EMPTY = newCloud();
let cache: CloudState | null = null;
const listeners = new Set<() => void>();
const local = () => (typeof window === "undefined" ? null : window.localStorage);

function current(): CloudState {
  if (!cache) cache = loadCloud(local()?.getItem(CLOUD_STORAGE_KEY) ?? null);
  return cache;
}

function dispatch(a: CloudAction) {
  cache = cloudReducer(current(), a);
  try {
    local()?.setItem(CLOUD_STORAGE_KEY, saveCloud(cache));
  } catch {
    // Storage may be full or blocked. The playground still works for this visit.
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}

/** The playground state with a polite message for every change. */
export function useCloud() {
  const state = useSyncExternalStore(subscribe, current, () => EMPTY);
  const [said, setSaid] = useState("");
  // The same words twice in a row are still announced: clear first, then say.
  const say = useCallback((text: string) => {
    dispatch({ kind: "say", text });
    setSaid("");
    window.setTimeout(() => setSaid(text), 30);
  }, []);
  const setGraph = useCallback((graph: CloudGraph) => dispatch({ kind: "setGraph", graph }), []);
  const setProgress = useCallback((progress: Progress) => dispatch({ kind: "setProgress", progress }), []);
  const setLevel = useCallback(
    (level: Level) => {
      const why = lockedReason(current().progress, level);
      if (why) say(why);
      else dispatch({ kind: "setLevel", level });
    },
    [say],
  );
  const reset = useCallback(() => dispatch({ kind: "reset" }), []);
  return { ...state, said, say, setGraph, setProgress, setLevel, reset };
}
