import { DATA_CONCEPTS, catalog as defaultCatalog, type Catalog, type Concept } from "../catalog";
import { nodeName, resolveNode, type CloudGraph, type CloudNode } from "../graph";
import { roleOf } from "../curriculum";

/**
 * Mental map: the student walks a path through the plan from memory. The studio names a start
 * and an end, the student names the parts in between and pure code checks every link. No AI.
 */

export interface RecallTask {
  from: string;
  to: string;
  /** The shortest path, node ids from start to end. */
  path: string[];
}

export interface RecallVerdict {
  ok: boolean;
  said: string;
  /** Links walked correctly. */
  steps: number;
  /** Index of the first piece that went wrong. Equals the piece count when the path stops early. */
  firstWrong?: number;
}

const nameOf = (g: CloudGraph, id: string, cat: Catalog) => {
  const n = g.nodes.find((x) => x.id === id);
  const r = n ? resolveNode(n, cat) : undefined;
  return r ? nodeName(r) : (n?.label ?? id);
};

const nextOf = (g: CloudGraph, id: string) => g.edges.filter((e) => e.from === id).map((e) => e.to);
const linked = (g: CloudGraph, a: string, b: string) => g.edges.some((e) => e.from === a && e.to === b);

/** Shortest paths from one node, as a map from node id to the path that reaches it. */
function bfs(g: CloudGraph, start: string): Map<string, string[]> {
  const seen = new Map<string, string[]>([[start, [start]]]);
  const queue = [start];
  while (queue.length > 0) {
    const at = queue.shift()!;
    for (const to of nextOf(g, at)) {
      if (seen.has(to)) continue;
      seen.set(to, [...seen.get(at)!, to]);
      queue.push(to);
    }
  }
  return seen;
}

/**
 * Chooses a path to walk: from an actor to a part two or more links away, a data store when one
 * is reachable. Longer paths come first and the seed picks among them. Null when none exists.
 */
export function recallTask(graph: CloudGraph, seed = 0, cat: Catalog = defaultCatalog): RecallTask | null {
  const isData = (n: CloudNode) => DATA_CONCEPTS.has(roleOf(n, cat) as Concept);
  const all: (RecallTask & { data: boolean })[] = [];
  for (const actor of graph.nodes.filter((n) => roleOf(n, cat) === "visitor")) {
    for (const [to, path] of bfs(graph, actor.id)) {
      const node = graph.nodes.find((n) => n.id === to);
      if (node && path.length >= 3) all.push({ from: actor.id, to, path, data: isData(node) });
    }
  }
  const data = all.filter((t) => t.data);
  const pool = (data.length > 0 ? data : all).sort((a, b) => b.path.length - a.path.length);
  if (pool.length === 0) return null;
  const { from, to, path } = pool[Math.abs(Math.trunc(seed)) % pool.length]!;
  return { from, to, path };
}

/** The question the studio says for a task. */
export function recallQuestion(graph: CloudGraph, task: RecallTask, cat: Catalog = defaultCatalog): string {
  return `Without hearing your plan, say the path a request takes from the ${nameOf(graph, task.from, cat)} to the ${nameOf(graph, task.to, cat)}. Name each part and put "then" between them.`;
}

const ARTICLES = new Set(["the", "a", "an", "my", "our"]);
const single = (w: string) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
/** Lower case, no punctuation, no articles, no plurals. */
export const normalizeName = (s: string) =>
  s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w && !ARTICLES.has(w))
    .map(single)
    .join(" ");

const SPLIT = /\s*(?:,|;|→|->|=>|>|\bthen\b|\bto\b|\band\b|\bnext\b)\s*/i;

/** Splits spoken or typed words into part names. */
export const recallPieces = (words: string) => words.split(SPLIT).map((p) => p.trim()).filter((p) => normalizeName(p) !== "");

/** Every node a piece could mean: exact names first, then aliases, then a partial label match. */
function candidates(g: CloudGraph, piece: string, cat: Catalog): string[] {
  const want = normalizeName(piece);
  const exact: string[] = [];
  const alias: string[] = [];
  const part: string[] = [];
  for (const n of g.nodes) {
    const r = resolveNode(n, cat);
    const names = [n.id, n.label ?? "", n.service ?? "", n.actor ?? ""];
    if (r?.kind === "service") names.push(r.service.name);
    if (r?.kind === "actor") names.push(r.actor.name, "visitor");
    if (names.some((x) => x && normalizeName(x) === want)) exact.push(n.id);
    else if (r?.kind === "service" && r.service.aliases.some((a) => normalizeName(a) === want)) alias.push(n.id);
    else if (n.label && want.split(" ").every((w) => normalizeName(n.label!).split(" ").includes(w))) part.push(n.id);
  }
  return exact.length > 0 ? exact : alias.length > 0 ? alias : part;
}

/** Checks a walk the student said. Any path along real links from start to end counts. */
export function checkRecall(graph: CloudGraph, task: RecallTask, words: string, cat: Catalog = defaultCatalog): RecallVerdict {
  const name = (id: string) => nameOf(graph, id, cat);
  const pieces = recallPieces(words);
  if (pieces.length === 0) return { ok: false, said: "Say at least one part of the path.", steps: 0, firstWrong: 0 };
  const walk: string[] = [];
  let prev = task.from;
  let steps = 0;
  for (let i = 0; i < pieces.length; i++) {
    const found = candidates(graph, pieces[i]!, cat);
    const right = `You were right up to the ${name(prev)}.`;
    if (found.length === 0) {
      return { ok: false, said: `I did not find "${pieces[i]}" in your plan. ${i > 0 ? right : ""}`.trim(), steps, firstWrong: i };
    }
    if (i === 0 && found.includes(task.from)) {
      walk.push(task.from);
      continue;
    }
    const pick = found.find((id) => linked(graph, prev, id));
    if (!pick) {
      return { ok: false, said: `The ${name(prev)} is not linked to the ${name(found[0]!)}. ${right}`, steps, firstWrong: i };
    }
    if (walk.length === 0) walk.push(task.from);
    walk.push(pick);
    prev = pick;
    steps++;
  }
  if (prev !== task.to) {
    return { ok: false, said: `Every link is right up to the ${name(prev)}, but the path stops there. Keep going to the ${name(task.to)}.`, steps, firstWrong: pieces.length };
  }
  return { ok: true, said: `Yes. ${walk.map(name).join(", then ")}. ${steps} links, all real.`, steps };
}
