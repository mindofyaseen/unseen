import { catalog as defaultCatalog, CONCEPT_LABEL, type Catalog } from "../catalog";
import { nodeName, resolveNode, type CloudGraph, type CloudNode } from "../graph";
import { applyOps, type BuildOp } from "./ops";

/**
 * Architect and builder: the blind student gives orders in words and a sighted friend builds
 * them. Orders are read by fixed rules only, so this works offline with no model. Nothing here
 * changes the plan on screen: the intended plan lives beside it until the build is checked.
 */

/** One order: the build steps it stands for and the plain sentence the builder reads. */
export interface Order {
  words: string;
  ops: BuildOp[];
  sentence: string;
}

export interface ArchitectPlan {
  start: CloudGraph;
  orders: Order[];
  intended: CloudGraph;
}

export type OrderResult = { ok: true; plan: ArchitectPlan; order: Order; said: string } | { ok: false; reason: string };

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9' ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
const tidy = (s: string) =>
  s
    .trim()
    .replace(/^["']+|["'.!?,]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
const dropArticle = (s: string) => s.replace(/^(?:a|an|the|one|another|new)\s+/i, "");

/** Joins with commas and a final "and", with no comma before it. */
export function joinAnd(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

const ACTOR_WORDS: Record<string, string> = { visitor: "user", user: "user", person: "user", student: "user", parent: "user", device: "device", sensor: "device", phone: "device" };

/** The catalog part named by a few words: an actor, or the service whose name, id or alias fits. */
function findKind(words: string, cat: Catalog): { service?: string; actor?: string; name: string } | null {
  const q = norm(dropArticle(words)).replace(/\s+(?:service|part)$/, "");
  if (!q) return null;
  const actor = ACTOR_WORDS[q] ?? ACTOR_WORDS[q.replace(/s$/, "")];
  if (actor) return { actor, name: cat.actorById(actor)?.name ?? q };
  const hit = cat.search(q, 1)[0];
  if (!hit || hit.score < 60) return null;
  return { service: hit.service.id, name: hit.service.name };
}

const spoken = (n: CloudNode, cat: Catalog) => {
  const r = resolveNode(n, cat);
  return r ? nodeName(r) : n.id;
};

/** A part of the plan named by its label, its id or its service. Ambiguity is a reason, not a guess. */
function findNode(graph: CloudGraph, words: string, cat: Catalog): { node: CloudNode } | { reason: string } {
  const raw = tidy(words);
  const q = norm(dropArticle(raw));
  if (!q) return { reason: "Say which part you mean." };
  const byName = graph.nodes.filter((n) => norm(spoken(n, cat)) === q || n.id.toLowerCase() === q);
  if (byName.length === 1) return { node: byName[0]! };
  let same = byName;
  if (!same.length) {
    const kind = findKind(q, cat);
    same = kind ? graph.nodes.filter((n) => (kind.service ? n.service === kind.service : n.actor === kind.actor)) : [];
  }
  if (same.length === 1) return { node: same[0]! };
  if (same.length > 1) return { reason: `Your plan has more than one ${raw}. Say its name, such as ${joinAnd(same.slice(0, 3).map((n) => spoken(n, cat)))}.` };
  return { reason: `There is no part called ${raw} in your plan.` };
}

function freshId(graph: CloudGraph, base: string): string {
  const stem = base.slice(0, 36);
  for (let n = 1; ; n++) {
    const id = `${stem}-${n}`;
    if (!graph.nodes.some((x) => x.id === id)) return id;
  }
}

const ADD = /^(?:please\s+)?(?:add|put in|place|create|drop in|bring in)\s+(.+?)(?:,?\s+(?:and\s+)?(?:call|name)\s+it\s+|,?\s+(?:called|named)\s+)(.+?)(?:\s+(after|before|behind|in front of)\s+(.+))?$/i;
const ADD_PLAIN = /^(?:please\s+)?(?:add|put in|place|create|drop in|bring in)\s+(.+?)(?:\s+(after|before|behind|in front of)\s+(.+))?$/i;
const LINK = /^(?:please\s+)?(?:link|connect|wire up|wire|join|attach|point)\s+(.+?)\s+(?:to|with|into|and)\s+(.+)$/i;
const SENDS = /^(.+?)\s+(?:sends?|talks?|calls?|goes)\s+(?:work\s+)?to\s+(.+)$/i;
const REMOVE = /^(?:please\s+)?(?:remove|delete|take out|drop)\s+(.+)$/i;
const RENAME = /^(?:please\s+)?rename\s+(.+?)\s+(?:to|as)\s+(.+)$/i;

type Parsed = { ops: BuildOp[]; sentences: string[] } | { reason: string };

/** Turns one order into build steps and plain sentences by rule. No model is asked. */
export function readOrder(graph: CloudGraph, words: string, cat: Catalog = defaultCatalog): Parsed {
  const t = tidy(words);
  if (!t) return { reason: "Say an order first, for example: add CloudFront and call it Nearby copies." };

  const withName = ADD.exec(t);
  const plain = withName ? null : ADD_PLAIN.exec(t);
  if (withName || plain) {
    const [what, label, where, other] = withName
      ? [withName[1]!, tidy(withName[2]!), withName[3], withName[4]]
      : [plain![1]!, undefined, plain![2], plain![3]];
    const kind = findKind(what, cat);
    if (!kind) return { reason: `I do not know a part called ${dropArticle(tidy(what))}. Try a service name such as SQS or CloudFront.` };
    if (label !== undefined && (label.length < 1 || label.length > 60)) return { reason: "Give the part a name of at most 60 letters." };
    const id = freshId(graph, kind.service ?? kind.actor!);
    const op: BuildOp = { op: "add", service: kind.service ?? kind.actor!, id, ...(label ? { label } : {}) };
    const title = kind.actor ? `a ${kind.name.toLowerCase()}` : kind.name;
    const ops: BuildOp[] = [op];
    const sentences = [`Add ${title}${label ? ` and call it ${label}` : ""}.`];
    const newName = label ?? kind.name;
    if (where && other) {
      const found = findNode(graph, other, cat);
      if ("reason" in found) return found;
      const otherName = spoken(found.node, cat);
      if (/^(after|behind)$/i.test(where)) {
        ops.push({ op: "connect", from: found.node.id, to: id });
        sentences.push(`Link ${otherName} to ${newName}.`);
      } else {
        ops.push({ op: "connect", from: id, to: found.node.id });
        sentences.push(`Link ${newName} to ${otherName}.`);
      }
    }
    return { ops, sentences };
  }

  const rename = RENAME.exec(t);
  if (rename) {
    const found = findNode(graph, rename[1]!, cat);
    if ("reason" in found) return found;
    const label = tidy(rename[2]!);
    if (label.length < 1 || label.length > 60) return { reason: "Give the part a name of at most 60 letters." };
    return { ops: [{ op: "rename", id: found.node.id, label }], sentences: [`Rename ${spoken(found.node, cat)} to ${label}.`] };
  }

  const remove = REMOVE.exec(t);
  if (remove) {
    const found = findNode(graph, remove[1]!, cat);
    if ("reason" in found) return found;
    return { ops: [{ op: "remove", id: found.node.id }], sentences: [`Remove ${spoken(found.node, cat)} and its links.`] };
  }

  const link = LINK.exec(t) ?? SENDS.exec(t);
  if (link) {
    const from = findNode(graph, link[1]!, cat);
    if ("reason" in from) return from;
    const to = findNode(graph, link[2]!, cat);
    if ("reason" in to) return to;
    return { ops: [{ op: "connect", from: from.node.id, to: to.node.id }], sentences: [`Link ${spoken(from.node, cat)} to ${spoken(to.node, cat)}.`] };
  }

  return { reason: "I did not understand that order. Start with add, link, rename or remove, for example: link Student to Nearby copies." };
}

/** A fresh plan for the architect, starting from the plan on screen. */
export function beginPlan(start: CloudGraph): ArchitectPlan {
  return { start, orders: [], intended: start };
}

/**
 * Adds one order to the intended plan. If the words are not understood, or any step does not
 * fit the plan, the whole order is kept out and the reason is given.
 */
export function giveOrder(plan: ArchitectPlan, words: string, cat: Catalog = defaultCatalog): OrderResult {
  const parsed = readOrder(plan.intended, words, cat);
  if ("reason" in parsed) return { ok: false, reason: parsed.reason };
  const r = applyOps(plan.intended, parsed.ops, cat);
  if (r.refused.length) return { ok: false, reason: `That order was kept out. ${r.refused[0]!.reason}` };
  const order: Order = { words: tidy(words), ops: parsed.ops, sentence: parsed.sentences.join(" ") };
  const next = { start: plan.start, orders: [...plan.orders, order], intended: r.graph };
  return { ok: true, plan: next, order, said: `Order ${next.orders.length}: ${order.sentence}` };
}

/** Takes back the last order and rebuilds the intended plan from the start. */
export function undoOrder(plan: ArchitectPlan, cat: Catalog = defaultCatalog): ArchitectPlan {
  const orders = plan.orders.slice(0, -1);
  const intended = applyOps(plan.start, orders.flatMap((o) => o.ops), cat).graph;
  return { start: plan.start, orders, intended };
}

/** The orders as plain sentences, one for each order, in the order given. */
export const orderSentences = (plan: ArchitectPlan): string[] => plan.orders.map((o) => o.sentence);

/** The orders as one numbered text, for speaking or reading out. */
export const orderListText = (plan: ArchitectPlan): string => plan.orders.map((o, i) => `${i + 1}. ${o.sentence}`).join(" ");

export interface BuildCompare {
  same: boolean;
  missingParts: string[];
  extraParts: string[];
  missingLinks: string[];
  extraLinks: string[];
  said: string;
}

/** What a part is, ignoring its id: its service or actor and the name it is spoken by. */
function partKey(n: CloudNode, cat: Catalog): string {
  return `${n.service ? `s:${n.service}` : `a:${n.actor ?? ""}`}|${norm(spoken(n, cat))}`;
}

function describe(n: CloudNode, cat: Catalog): string {
  const r = resolveNode(n, cat);
  if (!r) return `a part called ${n.label ?? n.id}`;
  if (r.kind === "actor") return n.label ? `a ${r.actor.name.toLowerCase()} called ${n.label}` : `a ${r.actor.name.toLowerCase()}`;
  return n.label ? `${CONCEPT_LABEL[r.service.concept]} called ${n.label} (${r.service.name})` : r.service.name;
}

/** Items of `a` left over after taking out the ones in `b`, counted like a bag. */
function leftOver<T>(a: readonly { key: string; item: T }[], b: readonly { key: string }[]): T[] {
  const count = new Map<string, number>();
  for (const x of b) count.set(x.key, (count.get(x.key) ?? 0) + 1);
  const out: T[] = [];
  for (const x of a) {
    const c = count.get(x.key) ?? 0;
    if (c > 0) count.set(x.key, c - 1);
    else out.push(x.item);
  }
  return out;
}

/**
 * Compares the plan the builder made with the plan the architect ordered. Parts match by service
 * and spoken name; links match by the parts at each end. Ids and order do not matter.
 */
export function compareBuild(intended: CloudGraph, built: CloudGraph, cat: Catalog = defaultCatalog): BuildCompare {
  const parts = (g: CloudGraph) => g.nodes.map((n) => ({ key: partKey(n, cat), item: describe(n, cat) }));
  const links = (g: CloudGraph) => {
    const byId = new Map(g.nodes.map((n) => [n.id, n]));
    return g.edges.flatMap((e) => {
      const from = byId.get(e.from);
      const to = byId.get(e.to);
      if (!from || !to) return [];
      return [{ key: `${partKey(from, cat)}>${partKey(to, cat)}`, item: `link from ${spoken(from, cat)} to ${spoken(to, cat)}` }];
    });
  };
  const [pi, pb, li, lb] = [parts(intended), parts(built), links(intended), links(built)];
  const missingParts = leftOver(pi, pb);
  const extraParts = leftOver(pb, pi);
  const missingLinks = leftOver(li, lb);
  const extraLinks = leftOver(lb, li);
  const missing = [...missingParts, ...missingLinks];
  const extra = [...extraParts, ...extraLinks];
  const same = !missing.length && !extra.length;
  const said = same
    ? "The build matches your plan."
    : [missing.length ? `Missing: ${joinAnd(missing)}.` : "", extra.length ? `Extra: ${joinAnd(extra)}.` : ""].filter(Boolean).join(" ");
  return { same, missingParts, extraParts, missingLinks, extraLinks, said };
}
