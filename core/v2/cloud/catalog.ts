import { z } from "zod";
import raw from "./services-50.json";

/**
 * AWS Playground by Ear: the service catalog. Fifty AWS services, each told in plain words with an
 * everyday analogy, so a student with no cloud knowledge can learn what a part is for before its
 * name. Every latency, capacity and cost value is a teaching model, not a measurement of AWS. The
 * catalog is plain data in services-50.json and is checked here when it loads.
 */

export const FAMILIES = ["compute", "storage", "network", "integration", "security", "ai_monitoring"] as const;
export const Family = z.enum(FAMILIES);
export type Family = z.infer<typeof Family>;

/** The beginner role of a part. Edges are checked by role, so new services slot in easily. */
export const CONCEPTS = [
  "hosting",
  "compute-worker",
  "compute-server",
  "container",
  "batch-jobs",
  "storage",
  "archive",
  "disk",
  "shared-files",
  "database",
  "cache",
  "warehouse",
  "graph-database",
  "private-network",
  "subnet",
  "internet-door",
  "outbound-door",
  "dns",
  "cdn",
  "api-door",
  "load-balancer",
  "realtime-api",
  "queue",
  "topic",
  "event-bus",
  "workflow",
  "stream",
  "email",
  "permissions",
  "sign-in",
  "keys",
  "secrets",
  "security-wall",
  "ddos-shield",
  "audit-log",
  "threat-detection",
  "ai-model",
  "ai-guard",
  "speech",
  "listening",
  "vision",
  "ml-lab",
  "monitoring",
  "tracing",
] as const;
export const Concept = z.enum(CONCEPTS);
export type Concept = z.infer<typeof Concept>;

/** How each role is said aloud, with its article, for calm sentences. */
export const CONCEPT_LABEL: Readonly<Record<Concept, string>> = {
  hosting: "a website host",
  "compute-worker": "a compute worker",
  "compute-server": "a server",
  container: "a container runner",
  "batch-jobs": "a batch job runner",
  storage: "file storage",
  archive: "an archive",
  disk: "a disk",
  "shared-files": "a shared folder",
  database: "a database",
  cache: "a cache",
  warehouse: "a data warehouse",
  "graph-database": "a graph database",
  "private-network": "a private network",
  subnet: "a subnet",
  "internet-door": "an internet gateway",
  "outbound-door": "an outbound door",
  dns: "a name directory",
  cdn: "a content network",
  "api-door": "an API door",
  "load-balancer": "a load balancer",
  "realtime-api": "a live updates API",
  queue: "a queue",
  topic: "a notification topic",
  "event-bus": "an event router",
  workflow: "a step by step workflow",
  stream: "a data stream",
  email: "an email sender",
  permissions: "permissions",
  "sign-in": "a sign in service",
  keys: "a key locker",
  secrets: "a secrets safe",
  "security-wall": "a security wall",
  "ddos-shield": "a flood shield",
  "audit-log": "an audit log",
  "threat-detection": "a threat watcher",
  "ai-model": "an AI model",
  "ai-guard": "an AI guardrail",
  speech: "a speaking voice",
  listening: "a listening service",
  vision: "an image reader",
  "ml-lab": "a machine learning lab",
  monitoring: "monitoring",
  tracing: "request tracing",
};

/** Roles that hold data. A cache in front of these cuts the load and the wait. */
export const DATA_CONCEPTS: ReadonlySet<Concept> = new Set<Concept>(["database", "storage", "warehouse", "graph-database", "shared-files", "archive", "disk"]);

const Kebab = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "id must be kebab case");
const Text = z.string().min(3).max(240);

export const FailureMode = z.strictObject({ id: Kebab, plain: Text, fix: Text });
export type FailureMode = z.infer<typeof FailureMode>;

export const BlockRule = z.strictObject({
  /** A concept or a service id. */
  to: z.string().min(1),
  reason: Text,
});
export type BlockRule = z.infer<typeof BlockRule>;

export const Service = z.strictObject({
  id: Kebab,
  name: z.string().min(2).max(60),
  family: Family,
  concept: Concept,
  analogy: Text,
  oneLine: Text,
  /** Teaching model values in milliseconds, not measurements. coldMs is the whole wait on a cold start. */
  latency: z.strictObject({ typicalMs: z.number().min(0), coldMs: z.number().positive().optional() }),
  /** Teaching model capacity of one copy, in requests a second. */
  throughputRps: z.number().positive(),
  costTier: z.enum(["free", "per_call", "per_hour", "always_on"]),
  /** 0 to 10: how much it costs while nobody is using it. */
  idleCostScore: z.number().min(0).max(10),
  /** How heavy one call is next to an ordinary call. Defaults to 1. */
  callWeight: z.number().positive().optional(),
  zone: z.enum(["public", "edge", "private", "managed"]),
  /** True when the work it sends on is fire and forget, so the visitor does not wait for it. */
  asyncOut: z.boolean(),
  /** True when it already spreads over several zones without extra copies. */
  multiAz: z.boolean(),
  /** True when the app needs a password to reach it. */
  needsSecret: z.boolean(),
  /** Concepts or service ids it may send work to. */
  canConnectTo: z.array(z.string().min(1)),
  blocked: z.array(BlockRule),
  failureModes: z.array(FailureMode).min(1),
  stage: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  aliases: z.array(z.string().min(1)).min(1),
});
export type Service = z.infer<typeof Service>;
export type Stage = Service["stage"];

export const CatalogFile = z.strictObject({ modelNote: z.string().min(10), services: z.array(Service) });

/** People and devices that start requests. They are not AWS services and are always unlocked. */
export interface Actor {
  id: string;
  name: string;
  analogy: string;
  oneLine: string;
  canConnectTo: readonly string[];
  blocked: readonly BlockRule[];
}

const BEHIND_A_DOOR = "A database should sit behind a door. Let the visitor reach an API door first, then a worker that checks the request before it touches the data.";
const ACTOR_BLOCKS: readonly BlockRule[] = [
  { to: "database", reason: BEHIND_A_DOOR },
  { to: "cache", reason: "A cache is a private notebook for your workers. Let visitors reach an API door and let a worker read the cache." },
  { to: "warehouse", reason: "A data warehouse is for reports inside the team. Visitors should reach it only through an API door and a worker." },
  { to: "graph-database", reason: BEHIND_A_DOOR },
  { to: "shared-files", reason: "A shared folder belongs to your servers. Serve files to visitors from S3 through CloudFront." },
  { to: "disk", reason: "A disk is fixed inside one server. Visitors reach the server, never its disk." },
  { to: "archive", reason: "An archive is a cold storeroom. Bring files back to normal storage before visitors ask for them." },
  { to: "secrets", reason: "Passwords must never be handed to visitors. Only your workers should open the secrets safe." },
  { to: "keys", reason: "The key locker is for your workers only. A visitor should never touch the keys." },
  { to: "compute-worker", reason: "A worker waits behind a door. Put API Gateway in front so every call is checked first." },
  { to: "container", reason: "Containers sit in the private part of the network. Put a load balancer or an API door in front." },
  { to: "queue", reason: "Let a door check the request before work is added to the line. Put API Gateway in front of the queue." },
  { to: "ai-model", reason: "Calling the AI model straight from the visitor would hand out your keys. Let a worker call it and check the answer." },
  { to: "private-network", reason: "A private network is a fenced area, not a place to call. Visitors come in through a door such as a load balancer." },
  { to: "subnet", reason: "Visitors do not call a subnet. They come in through an internet gateway or a load balancer." },
  { to: "outbound-door", reason: "This back door only lets your servers out. Nothing from outside can come in through it." },
];

export const ACTORS: readonly Actor[] = [
  {
    id: "user",
    name: "Visitor",
    analogy: "A student opening the app on a phone or laptop.",
    oneLine: "A person using your app from the internet.",
    canConnectTo: ["hosting", "cdn", "dns", "api-door", "load-balancer", "realtime-api", "sign-in", "security-wall", "ddos-shield", "storage", "compute-server", "internet-door"],
    blocked: ACTOR_BLOCKS,
  },
  {
    id: "device",
    name: "Device",
    analogy: "A talking calculator or a classroom sensor that sends readings on its own.",
    oneLine: "A phone app or a device that calls your app without a person pressing anything.",
    canConnectTo: ["api-door", "realtime-api", "stream", "dns", "sign-in", "cdn", "security-wall"],
    blocked: ACTOR_BLOCKS,
  },
];

export interface SearchHit {
  service: Service;
  score: number;
  matchedOn: "name" | "id" | "alias" | "analogy" | "description";
}

export interface Catalog {
  modelNote: string;
  services: readonly Service[];
  actors: readonly Actor[];
  byId(id: string): Service | undefined;
  actorById(id: string): Actor | undefined;
  byFamily(family: Family): Service[];
  byConcept(concept: Concept): Service[];
  /** Every service a student at this stage may use: stages are cumulative. */
  unlocked(stage: Stage): Service[];
  search(query: string, limit?: number): SearchHit[];
  counts(): { total: number; byFamily: Record<Family, number>; byStage: Record<Stage, number>; unlocked: Record<Stage, number> };
}

const compact = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");
const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
/** Small words that carry no meaning in a search. */
const STOP = new Set(["a", "an", "the", "of", "to", "and", "or", "in", "on", "for", "is", "it", "you", "your", "at", "by", "with", "that", "so", "be", "as", "what"]);

/** En dash and em dash, written as code points so the source itself holds neither. */
export const LONG_DASH = new RegExp(`[${String.fromCharCode(0x2013)}${String.fromCharCode(0x2014)}]`);

export class CatalogError extends Error {
  constructor(readonly issues: string[]) {
    super(`The cloud catalog has ${issues.length} problem${issues.length === 1 ? "" : "s"}:\n${issues.map((i) => `- ${i}`).join("\n")}`);
    this.name = "CatalogError";
  }
}

/** Checks the catalog file and builds the lookups. Throws CatalogError listing every issue. */
export function loadCatalog(input: unknown = raw): Catalog {
  const parsed = CatalogFile.safeParse(input);
  if (!parsed.success) {
    throw new CatalogError(parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`));
  }
  const { services, modelNote } = parsed.data;
  const issues: string[] = [];
  const ids = new Map<string, Service>();
  const seen = { name: new Set<string>(), analogy: new Set<string>() };
  for (const s of services) {
    if (ids.has(s.id)) issues.push(`duplicate id "${s.id}"`);
    ids.set(s.id, s);
    const n = compact(s.name);
    if (seen.name.has(n)) issues.push(`duplicate name "${s.name}"`);
    seen.name.add(n);
    const a = compact(s.analogy);
    if (seen.analogy.has(a)) issues.push(`duplicate analogy on "${s.id}"`);
    seen.analogy.add(a);
    for (const t of [s.name, s.analogy, s.oneLine, ...s.blocked.map((b) => b.reason), ...s.failureModes.flatMap((f) => [f.plain, f.fix])]) {
      if (LONG_DASH.test(t)) issues.push(`"${s.id}" uses a long dash`);
    }
  }
  for (const actor of ACTORS) if (ids.has(actor.id)) issues.push(`actor id "${actor.id}" clashes with a service`);
  const concepts = new Set<string>(CONCEPTS);
  const resolves = (ref: string) => concepts.has(ref) || ids.has(ref);
  for (const s of services) {
    for (const ref of s.canConnectTo) if (!resolves(ref)) issues.push(`"${s.id}" can connect to unknown "${ref}"`);
    for (const b of s.blocked) {
      if (!resolves(b.to)) issues.push(`"${s.id}" blocks unknown "${b.to}"`);
      if (s.canConnectTo.includes(b.to)) issues.push(`"${s.id}" both allows and blocks "${b.to}"`);
    }
  }
  for (const actor of ACTORS) for (const ref of [...actor.canConnectTo, ...actor.blocked.map((b) => b.to)]) if (!resolves(ref)) issues.push(`actor "${actor.id}" refers to unknown "${ref}"`);
  if (issues.length) throw new CatalogError(issues);

  const actors = new Map(ACTORS.map((a) => [a.id, a]));
  const unlocked = (stage: Stage) => services.filter((s) => s.stage <= stage);

  const search = (query: string, limit = 10): SearchHit[] => {
    const q = compact(query);
    const qWords = words(query).filter((w) => !STOP.has(w));
    if (!q) return [];
    const hits: SearchHit[] = [];
    for (const s of services) {
      let best: SearchHit | null = null;
      const take = (score: number, matchedOn: SearchHit["matchedOn"]) => {
        if (!best || score > best.score) best = { service: s, score, matchedOn };
      };
      if (compact(s.name) === q) take(100, "name");
      if (compact(s.id) === q) take(95, "id");
      if (s.aliases.some((a) => compact(a) === q)) take(90, "alias");
      if (compact(s.name).startsWith(q) && q.length >= 2) take(70, "name");
      if (q.length >= 3 && s.aliases.some((a) => compact(a).includes(q))) take(60, "alias");
      if (qWords.length) {
        const analogy = new Set(words(s.analogy));
        const found = qWords.filter((w) => analogy.has(w)).length;
        if (found === qWords.length) take(40 + Math.min(qWords.length, 5) * 2, "analogy");
        else if (found > 0) take(10 + found * 5, "analogy");
        const desc = new Set(words(`${s.oneLine} ${s.concept}`));
        if (qWords.every((w) => desc.has(w))) take(30, "description");
      }
      if (best) hits.push(best);
    }
    return hits.sort((a, b) => b.score - a.score || a.service.name.localeCompare(b.service.name)).slice(0, limit);
  };

  return {
    modelNote,
    services,
    actors: ACTORS,
    byId: (id) => ids.get(id),
    actorById: (id) => actors.get(id),
    byFamily: (family) => services.filter((s) => s.family === family),
    byConcept: (concept) => services.filter((s) => s.concept === concept),
    unlocked,
    search,
    counts: () => {
      const byFamily = Object.fromEntries(FAMILIES.map((f) => [f, services.filter((s) => s.family === f).length])) as Record<Family, number>;
      const byStage = { 1: 0, 2: 0, 3: 0 } as Record<Stage, number>;
      for (const s of services) byStage[s.stage]++;
      return { total: services.length, byFamily, byStage, unlocked: { 1: unlocked(1).length, 2: unlocked(2).length, 3: unlocked(3).length } };
    },
  };
}

/** The checked default catalog, loaded once. */
export const catalog: Catalog = loadCatalog();
export const byId = (id: string) => catalog.byId(id);
export const byFamily = (family: Family) => catalog.byFamily(family);
export const unlocked = (stage: Stage) => catalog.unlocked(stage);
export const search = (query: string, limit?: number) => catalog.search(query, limit);
export const counts = () => catalog.counts();
