import { catalog as defaultCatalog, type Catalog, type Concept } from "../catalog";
import { validateGraph, type CloudGraph, type CloudNode } from "../graph";
import { roleOf } from "../curriculum";

/**
 * Cloud coach: a plan with a hole in it. The coach takes out one part of each chosen role and
 * the student says, in their own words, what job is missing, then puts a part back.
 */

/** What each kind of part does, said without its service name or its concept name. */
export const JOB: Partial<Record<Concept, string>> = {
  cache: "something that keeps answers close so the same question is not asked again",
  queue: "a waiting line that holds work until a helper is free",
  "load-balancer": "something that shares visitors fairly between several helpers",
  database: "a place that remembers records, so they are still there tomorrow",
  storage: "a big shelf that keeps files such as recordings and photos",
  cdn: "copies of files kept near every visitor, so far away students do not wait",
  "ai-model": "a helper that reads text and writes a thoughtful answer",
  speech: "a voice that reads written words out loud",
  "event-bus": "an alarm clock that wakes the work at the right time",
  "realtime-api": "a live line that carries each answer to every screen at once",
  "compute-worker": "a helper that wakes up for each request, does the work and rests",
  "compute-server": "a computer that stays switched on and answers all day",
  container: "a packed box of code that runs the same way everywhere",
  "api-door": "a front gate that checks every request before it comes in",
  hosting: "the place that hands out the pages of the website",
  "sign-in": "a register that checks who each person is",
  monitoring: "a watcher that listens for trouble and raises a hand",
  email: "a postman that sends messages to people",
  topic: "a loudspeaker that tells many listeners at once",
  secrets: "a locked safe for passwords",
  permissions: "a list of who is allowed to do what",
  archive: "a cold storeroom for old copies kept just in case",
  vision: "eyes that look at a photo and say what is in it",
  listening: "ears that turn spoken words into text",
  workflow: "a checklist that runs steps in order",
  stream: "a conveyor belt of events that never stops",
};

const FALLBACK_JOB = "a part that does one job the plan now lacks";

/** Takes out the first node of each role and every link that touches it. */
export function holeOut(graph: CloudGraph, roles: Concept[], cat: Catalog = defaultCatalog): { half: CloudGraph; removed: CloudNode[] } {
  const removed: CloudNode[] = [];
  for (const role of roles) {
    const n = graph.nodes.find((x) => !removed.includes(x) && roleOf(x, cat) === role);
    if (n) removed.push(n);
  }
  const gone = new Set(removed.map((n) => n.id));
  const half: CloudGraph = {
    ...graph,
    nodes: graph.nodes.filter((n) => !gone.has(n.id)),
    edges: graph.edges.filter((e) => !gone.has(e.from) && !gone.has(e.to)),
  };
  return { half, removed };
}

/** One description per removed part, by its job only. */
export function missingWords(removed: CloudNode[], cat: Catalog = defaultCatalog): string[] {
  return removed.map((n) => {
    const role = roleOf(n, cat);
    if (!role || role === "visitor") return "a person who starts the requests";
    return JOB[role] ?? FALLBACK_JOB;
  });
}

type RoleLink = { dir: "out" | "in"; other: string };

/** The links of one node, said by the role at the other end. */
function roleLinks(graph: CloudGraph, id: string, cat: Catalog): RoleLink[] {
  const role = (nid: string) => {
    const n = graph.nodes.find((x) => x.id === nid);
    return (n && roleOf(n, cat)) ?? "unknown";
  };
  const out: RoleLink[] = [];
  for (const e of graph.edges) {
    if (e.from === id) out.push({ dir: "out", other: role(e.to) });
    if (e.to === id) out.push({ dir: "in", other: role(e.from) });
  }
  return out;
}

/**
 * True when the plan again holds a part of each role, linked the way the full plan linked it,
 * compared by role and never by id. The plan must also be valid.
 */
export function isRestored(half: CloudGraph, full: CloudGraph, roles: Concept[], cat: Catalog = defaultCatalog): boolean {
  if (!validateGraph(half, cat).ok) return false;
  const { removed } = holeOut(full, roles, cat);
  return removed.every((gone) => {
    const want = roleLinks(full, gone.id, cat);
    const role = roleOf(gone, cat);
    const count = (g: CloudGraph) => g.nodes.filter((n) => roleOf(n, cat) === role).length;
    if (count(half) < count(full)) return false;
    return half.nodes.some((cand) => {
      if (roleOf(cand, cat) !== role) return false;
      const have = roleLinks(half, cand.id, cat);
      return want.every((w) => have.some((h) => h.dir === w.dir && h.other === w.other));
    });
  });
}
