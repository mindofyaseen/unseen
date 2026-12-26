import type { Element, TactileDoc, Vec2 } from "@unseen/tactile-schema";
import { normalizedDistance } from "./sonify";

/**
 * Walk a node and edge diagram one node at a time (F19): trees, graphs, flowcharts and circuits.
 * A sighted student scans the picture; a blind student needs the structure. At each node the
 * student hears where they are and the ways on, picks a way with left and right, follows it with
 * down and goes back with up (in a tree, up is the parent). It is pure and headless: the Explorer
 * moves its cursor to the node it returns, so sound, haptics, Braille and the 3D all follow.
 */

export interface WalkNode {
  id: string;
  label: string;
  at: Vec2;
}

export interface WalkLink {
  edgeId: string | null;
  /** The node at the other end. */
  to: string;
  /** "out" follows an arrow, "in" goes against one, "both" is an undirected edge, "jump" has no edge. */
  dir: "out" | "in" | "both" | "jump";
  /** Edge label or value, for example "yes", "4" or "100 ohm". */
  note?: string;
}

type EdgeElement = Extract<Element, { type: "edge" }>;

const nameOf = (n: WalkNode) => n.label;
/** End a sentence once: "is n even?" stays as it is, "Start" becomes "Start.". */
export const sentence = (text: string) => (/[.?!]$/.test(text) ? text : `${text}.`);

/** A diagram can be walked when it has at least two nodes. Edges are optional (connect tasks). */
export function canWalk(doc: TactileDoc): boolean {
  return doc.elements.filter((e) => e.type === "node").length >= 2;
}

export class GraphWalk {
  readonly nodes = new Map<string, WalkNode>();
  private readonly edges: EdgeElement[];
  private readonly space: TactileDoc["space"];
  private readonly parent = new Map<string, string>();
  /** True when one root leads to every other node by exactly one way. */
  readonly isTree: boolean;
  readonly root: string;
  private here: string;
  private choice = 0;
  private trail: string[] = [];

  constructor(doc: TactileDoc) {
    this.space = doc.space;
    for (const el of doc.elements) if (el.type === "node") this.nodes.set(el.id, { id: el.id, label: el.label ?? el.id, at: el.at });
    this.edges = doc.elements.filter((e): e is EdgeElement => e.type === "edge" && this.nodes.has(e.from) && this.nodes.has(e.to));
    if (this.nodes.size === 0) throw new Error("GraphWalk needs at least one node");

    const incoming = new Map<string, number>();
    for (const e of this.edges) if (e.directed) incoming.set(e.to, (incoming.get(e.to) ?? 0) + 1);
    const roots = [...this.nodes.keys()].filter((id) => !incoming.has(id));
    // With one arrow into every node but the root, a node that is not reached lies on a loop of its own.
    const reached = new Set(roots.slice(0, 1));
    for (const id of reached) for (const e of this.edges) if (e.from === id) reached.add(e.to);
    this.isTree =
      roots.length === 1 &&
      this.edges.length === this.nodes.size - 1 &&
      this.edges.every((e) => e.directed) &&
      reached.size === this.nodes.size;
    if (this.isTree) for (const e of this.edges) this.parent.set(e.to, e.from);

    const byPlace = [...this.nodes.values()].sort((a, b) => b.at[1] - a.at[1] || a.at[0] - b.at[0]);
    const start = byPlace.find((n) => /^start\b/i.test(n.label));
    const source = byPlace.find((n) => !incoming.has(n.id) && this.edges.some((e) => e.directed && e.from === n.id));
    this.root = this.isTree ? roots[0]! : (start ?? source ?? byPlace[0]!).id;
    this.here = this.root;
  }

  /** A tree where no node has more than one child: a sequence, such as layers. */
  get isChain(): boolean {
    return this.isTree && [...this.nodes.keys()].every((id) => this.children(id).length <= 1);
  }

  private chainOrder(): string[] {
    const order = [this.root];
    for (let next = this.children(this.root)[0]; next; next = this.children(next)[0]) order.push(next);
    return order;
  }

  get current(): WalkNode {
    return this.nodes.get(this.here)!;
  }

  /** The ways on from a node: arrows out and plain edges first, left to right, then arrows in. */
  links(id = this.here): WalkLink[] {
    const out: WalkLink[] = [];
    const back: WalkLink[] = [];
    for (const e of this.edges) {
      const note = e.value ?? (e.label && e.label !== e.id ? e.label : undefined);
      const base = { edgeId: e.id, ...(note ? { note } : {}) };
      if (e.from === id) out.push({ ...base, to: e.to, dir: e.directed ? "out" : "both" });
      else if (e.to === id) (e.directed ? back : out).push({ ...base, to: e.from, dir: e.directed ? "in" : "both" });
    }
    const order = (a: WalkLink, b: WalkLink) => {
      const p = this.nodes.get(a.to)!.at;
      const q = this.nodes.get(b.to)!.at;
      return p[0] - q[0] || q[1] - p[1];
    };
    const links = [...out.sort(order), ...back.sort(order)];
    if (links.length > 0) return links;
    // A node with no edges (a connect task before any are drawn): offer the other nodes, nearest first.
    const far = (n: WalkNode) => normalizedDistance(n.at, this.nodes.get(id)!.at, this.space);
    return [...this.nodes.values()]
      .filter((n) => n.id !== id)
      .sort((a, b) => far(a) - far(b))
      .map((n) => ({ edgeId: null, to: n.id, dir: "jump" as const }));
  }

  /** In a tree, the children of a node, left to right. */
  children(id = this.here): string[] {
    return this.isTree ? this.links(id).filter((l) => l.dir === "out").map((l) => l.to) : [];
  }

  /** Words for one way on, for example "to B, yes" or "from A". */
  linkText(link: WalkLink): string {
    const name = nameOf(this.nodes.get(link.to)!);
    const word = link.dir === "in" ? "from" : link.dir === "jump" ? "jump to" : "to";
    return `${word} ${name}${link.note ? `, ${link.note}` : ""}`;
  }

  /** What the student hears on arriving at a node. */
  arrival(id = this.here): string {
    const node = this.nodes.get(id)!;
    const links = this.links(id);
    if (this.isChain) {
      // A sequence such as the layers of a leaf: position, then what Down reaches.
      const order = this.chainOrder();
      const k = order.indexOf(id);
      const next = order[k + 1];
      return `${k + 1} of ${order.length}: ${sentence(node.label)} ${next ? `Down: ${sentence(nameOf(this.nodes.get(next)!))}` : "The last one."}`;
    }
    if (this.isTree) {
      const kids = this.children(id);
      const up = this.parent.get(id);
      const depth = this.depth(id);
      const role = !up ? "Root" : kids.length === 0 ? "Leaf" : "Node";
      const parts = [`${role} ${node.label}, level ${depth}.`];
      if (up) {
        const siblings = this.children(up);
        parts.push(`Child ${siblings.indexOf(id) + 1} of ${siblings.length} of ${nameOf(this.nodes.get(up)!)}.`);
      }
      parts.push(kids.length ? `${kids.length} child${kids.length === 1 ? "" : "ren"}: ${kids.map((k) => nameOf(this.nodes.get(k)!)).join(", ")}.` : "No children.");
      return parts.join(" ");
    }
    if (links[0]?.dir === "jump") return `${sentence(node.label)} Not connected yet. Left and right choose another node.`;
    const ways = links.filter((l) => l.dir !== "in");
    const from = links.filter((l) => l.dir === "in");
    const parts = [sentence(node.label)];
    parts.push(ways.length ? sentence(`${ways.length} way${ways.length === 1 ? "" : "s"} on: ${ways.map((l) => this.linkText(l)).join("; ")}`) : "No way on from here.");
    if (from.length) parts.push(sentence(`Arrows in ${from.map((l) => this.linkText(l)).join("; ")}`));
    return parts.join(" ");
  }

  private depth(id: string): number {
    let d = 0;
    for (let at = this.parent.get(id); at; at = this.parent.get(at)) d++;
    return d;
  }

  /** The selected way on. */
  get selected(): WalkLink | null {
    return this.links()[this.choice] ?? null;
  }

  /** Move the choice of way on; returns the words for it. */
  select(direction: 1 | -1): { text: string; link: WalkLink | null } {
    const links = this.links();
    if (links.length === 0) return { text: "No way on from here.", link: null };
    this.choice = (this.choice + direction + links.length) % links.length;
    const link = links[this.choice]!;
    return { text: `${this.choice + 1} of ${links.length}: ${sentence(this.linkText(link))}`, link };
  }

  /** Follow the selected way (in a tree with nothing chosen, the first child). */
  follow(): { text: string; moved: boolean } {
    const link = this.selected;
    if (!link) return { text: "No way on from here.", moved: false };
    if (this.isTree && link.dir === "in")
      return { text: this.children().length ? "That way leads back to the parent. Up goes there." : "A leaf has no children. Up goes back to its parent.", moved: false };
    this.trail.push(this.here);
    return this.goTo(link.to, link.dir === "in" ? "Against the arrow. " : "");
  }

  /** Go back the way you came; in a tree, to the parent. */
  back(): { text: string; moved: boolean } {
    const to = this.isTree ? this.parent.get(this.here) : this.trail.pop();
    if (!to) return { text: this.isTree ? "This is the root." : "This is where you started.", moved: false };
    if (this.isTree) this.trail = [];
    const from = this.here;
    const res = this.goTo(to, "Back. ");
    // Coming back up a tree, the child you came from stays selected, so down returns to it.
    const i = this.links().findIndex((l) => l.to === from);
    if (i >= 0) this.choice = i;
    return res;
  }

  /** Jump to a node (Home goes to the root or start). */
  goTo(id: string, prefix = ""): { text: string; moved: boolean } {
    if (!this.nodes.has(id)) return { text: "There is no such node.", moved: false };
    this.here = id;
    this.choice = 0;
    return { text: prefix + this.arrival(id), moved: true };
  }

  home(): { text: string; moved: boolean } {
    this.trail = [];
    return this.goTo(this.root, this.isTree ? "" : "Start. ");
  }

  /** The node nearest a point, for when the student switches to walking from another mode. */
  nearest(at: Vec2): string {
    const far = (n: WalkNode) => normalizedDistance(n.at, at, this.space);
    return [...this.nodes.values()].reduce((best, n) => (far(n) < far(best) ? n : best)).id;
  }

  /** Where am I: the node, the selected way and how far from the start. */
  whereAmI(): string {
    const sel = this.selected;
    return `${this.arrival()}${sel ? ` Selected: ${sentence(this.linkText(sel))}` : ""}`;
  }

  /** The whole structure in words, for D: a tree as nested lists, a graph as an adjacency list. */
  outline(): string {
    if (this.isTree) {
      const lines: string[] = [];
      const visit = (id: string, depth: number) => {
        const kids = this.children(id);
        lines.push(`${"  ".repeat(depth)}${nameOf(this.nodes.get(id)!)}${kids.length ? `: ${kids.map((k) => nameOf(this.nodes.get(k)!)).join(", ")}` : ""}`);
        for (const k of kids) visit(k, depth + 1);
      };
      visit(this.root, 0);
      return `Tree from ${nameOf(this.nodes.get(this.root)!)}. ${lines.map((l) => l.trim()).join(". ")}.`;
    }
    const lines = [...this.nodes.values()].map((n) => {
      const ways = this.links(n.id).filter((l) => l.dir === "out" || l.dir === "both");
      return `${n.label} ${ways.length ? `to ${ways.map((l) => `${nameOf(this.nodes.get(l.to)!)}${l.note ? ` (${l.note})` : ""}`).join(", ")}` : "goes nowhere"}`;
    });
    return `${this.nodes.size} nodes and ${this.edges.length} connections. ${lines.join(". ")}.`;
  }
}
