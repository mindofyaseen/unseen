import { chunkFacts } from "../neuro/chunker";
import { catalog as defaultCatalog, type Catalog } from "./catalog";
import { depths } from "./export";
import { nodeName, resolveNode, validateGraph, type CloudEdge, type CloudGraph, type CloudNode } from "./graph";
import { CloudGraphError, simulate, type Traffic } from "./simulator";

/**
 * AWS Playground by Ear: the mentor. A student says a problem in everyday words and the mentor
 * names the part that solves it, why and a picture to hold on to. Matching is a fixed phrase and
 * keyword map, so the same words always give the same answer and only catalog ids come out.
 */

export const OFFER = "Shall I add it?" as const;

export interface MentorSuggestion {
  serviceId: string;
  why: string;
  analogy: string;
  offer: typeof OFFER;
  /** Which everyday problem matched. */
  problemId: string;
  score: number;
}

const normal = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;

function scoreProblem(p: Problem, text: string, words: string[]): number {
  let score = 0;
  for (const phrase of p.phrases) if (text.includes(normal(phrase))) score += 3;
  for (const k of p.keywords) if (words.some((w) => w.startsWith(k))) score += 1;
  return score;
}

/** Ranked suggestions for a problem in the student's own words. Empty when nothing matches. */
export function resolveProblem(text: string, limit = 3, cat: Catalog = defaultCatalog): MentorSuggestion[] {
  const t = normal(text);
  const words = t.trim().split(" ").filter(Boolean);
  const ranked = PROBLEMS.map((p, order) => ({ p, order, score: scoreProblem(p, t, words) }))
    .filter((r) => r.score >= 2 || (r.score >= 1 && r.p.phrases.length === 0))
    .sort((a, b) => b.score - a.score || a.order - b.order);
  const out: MentorSuggestion[] = [];
  for (const { p, score } of ranked) {
    for (const id of p.serviceIds) {
      if (out.some((s) => s.serviceId === id)) continue;
      const service = cat.byId(id);
      if (!service) continue;
      out.push({ serviceId: id, why: p.why, analogy: service.analogy, offer: OFFER, problemId: p.id, score });
    }
  }
  return out.slice(0, Math.max(1, limit));
}

export interface WhiteboardStep {
  index: number;
  nodes: CloudNode[];
  edges: CloudEdge[];
  /** Spoken in breaths of at most four facts. */
  breaths: string[][];
}

export interface Whiteboard {
  /** The step on offer. Repeats the same step until it is confirmed or rejected. */
  next(): WhiteboardStep | undefined;
  confirm(): CloudGraph;
  reject(): CloudGraph;
  readonly done: boolean;
  readonly built: CloudGraph;
}

/** Builds a finished plan one part at a time, from the visitor inward, asking before each part. */
export function createWhiteboard(blueprint: CloudGraph, cat: Catalog = defaultCatalog): Whiteboard {
  const check = validateGraph(blueprint, cat);
  if (!check.ok) throw new CloudGraphError(check.issues);
  const depth = depths(blueprint);
  const order = blueprint.nodes.map((n, i) => ({ n, i })).sort((a, b) => depth.get(a.n.id)! - depth.get(b.n.id)! || a.i - b.i).map((x) => x.n);
  const built: CloudGraph = { nodes: [], edges: [], ...(blueprint.regions ? { regions: [...blueprint.regions] } : {}) };
  const placed = new Set<string>();
  let cursor = 0;
  let pending: WhiteboardStep | undefined;
  const name = (id: string) => nodeName(resolveNode(blueprint.nodes.find((n) => n.id === id)!, cat)!);

  const build = (node: CloudNode): WhiteboardStep => {
    const edges = blueprint.edges.filter((e) => (e.from === node.id && placed.has(e.to)) || (e.to === node.id && placed.has(e.from)) || (e.from === node.id && e.to === node.id));
    const r = resolveNode(node, cat)!;
    const facts = [`Next part: ${nodeName(r)}.`, r.kind === "service" ? r.service.oneLine : r.actor.oneLine, r.kind === "service" ? r.service.analogy : r.actor.analogy];
    if (edges.length) facts.push(`It joins ${edges.map((e) => (e.from === node.id ? name(e.to) : name(e.from))).join(" and ")}.`);
    facts.push(OFFER);
    return { index: cursor, nodes: [node], edges, breaths: chunkFacts(facts) };
  };

  return {
    next() {
      if (!pending && cursor < order.length) pending = build(order[cursor]!);
      return pending;
    },
    confirm() {
      if (!pending) throw new Error("There is no part on offer. Ask for the next part first.");
      built.nodes.push(...pending.nodes);
      built.edges.push(...pending.edges);
      for (const n of pending.nodes) placed.add(n.id);
      pending = undefined;
      cursor++;
      return built;
    },
    reject() {
      if (!pending) throw new Error("There is no part on offer. Ask for the next part first.");
      pending = undefined;
      cursor++;
      return built;
    },
    get done() {
      return !pending && cursor >= order.length;
    },
    get built() {
      return built;
    },
  };
}

export interface NodeExplanation {
  nodeId: string;
  facts: string[];
  breaths: string[][];
}

/** Explains one part using only the plan, the catalog and, when traffic is given, the simulator. */
export function explainNode(graph: CloudGraph, nodeId: string, traffic?: Traffic, cat: Catalog = defaultCatalog): NodeExplanation {
  const node = graph.nodes.find((n) => n.id === nodeId);
  const r = node ? resolveNode(node, cat) : undefined;
  if (!node || !r) throw new Error(`There is no part called ${nodeId} in this plan.`);
  const name = (id: string) => {
    const n = graph.nodes.find((x) => x.id === id);
    const rr = n ? resolveNode(n, cat) : undefined;
    return rr ? nodeName(rr) : id;
  };
  const facts: string[] = [`${nodeName(r)}. ${r.kind === "service" ? r.service.oneLine : r.actor.oneLine}`, r.kind === "service" ? r.service.analogy : r.actor.analogy];
  const outs = graph.edges.filter((e) => e.from === nodeId).map((e) => name(e.to));
  const ins = graph.edges.filter((e) => e.to === nodeId).map((e) => name(e.from));
  if (outs.length) facts.push(`It sends work to ${outs.join(" and ")}.`);
  if (ins.length) facts.push(`It hears from ${ins.join(" and ")}.`);
  if (!outs.length && !ins.length) facts.push("It has no links yet.");
  if (traffic) {
    const m = simulate(graph, traffic, cat);
    const load = m.loads.find((l) => l.nodeId === nodeId);
    if (load) {
      facts.push(`At ${Math.round(m.demandRps)} requests a second it carries ${Math.round(load.loadRps)}, which is ${Math.round(load.utilization * 100)} percent of what it can take.`);
      facts.push(load.onRequestPath ? "A visitor waits on it." : "No visitor waits on it.");
    }
    const neck = m.bottlenecks.find((b) => b.nodeId === nodeId);
    if (neck) facts.push(neck.reason);
    if (m.singlePoints.includes(nodeId)) facts.push("It is a single point of failure: if it stops, the plan stops.");
  }
  if (r.kind === "service") facts.push(`Watch for this: ${r.service.failureModes[0]!.plain}`);
  return { nodeId, facts, breaths: chunkFacts(facts) };
}

/** One everyday problem and the catalog parts that solve it. */
export interface Problem {
  id: string;
  /** Whole phrases, worth three points each. */
  phrases: string[];
  /** Word starts, worth one point each. */
  keywords: string[];
  serviceIds: string[];
  why: string;
}

const P = (id: string, serviceIds: string[], phrases: string[], keywords: string[], why: string): Problem => ({ id, phrases, keywords, serviceIds, why });

/** The fixed map from everyday words to catalog ids. Order breaks ties. */
export const PROBLEMS: readonly Problem[] = [
  P("password-stolen", ["secrets-manager"], ["password stolen", "passwords safe", "hide the password", "password in the code"], ["password", "secret", "stolen", "steal", "leak"], "Secrets Manager keeps passwords in a locked safe, so they never sit in your code."),
  P("slow-far-away", ["cloudfront"], ["slow far away", "far away", "other countries", "slow for people abroad"], ["far", "abroad", "country", "countries", "slow", "distance"], "CloudFront keeps copies near each visitor, so far away people wait less."),
  P("too-many-visitors", ["sqs", "elastic-load-balancing"], ["too many visitors", "too many people", "busy evening", "traffic spike"], ["many", "crowd", "busy", "spike", "visitor", "overload"], "A queue holds work in a calm line and a load balancer shares visitors across several servers."),
  P("users-log-in", ["cognito"], ["log in", "sign in", "sign up", "user accounts"], ["login", "signin", "account", "member"], "Cognito lets people sign in and tells your app who is calling."),
  P("who-changed", ["cloudtrail"], ["who changed", "changed settings", "who deleted", "record of changes"], ["changed", "audit", "history", "who"], "CloudTrail keeps a diary of every change and who made it."),
  P("files-keep", ["s3"], ["keep files", "store files", "save photos", "upload files", "files keep"], ["file", "photo", "upload", "picture", "document", "keep", "store"], "S3 keeps any number of files safely and charges only for what you store."),
  P("old-files-cheap", ["s3-glacier"], ["old files", "rarely open", "archive files", "keep for years"], ["old", "cheap", "archive", "years", "rarely"], "Glacier is a cold storeroom: very cheap for files you seldom open."),
  P("send-email", ["ses"], ["send email", "send emails", "email users", "welcome email"], ["email", "mail", "newsletter"], "SES sends email from your app."),
  P("speak-text", ["polly"], ["speak text", "read aloud", "text to speech", "talk out loud"], ["speak", "voice", "aloud", "speech"], "Polly turns written words into a natural voice."),
  P("hear-speech", ["transcribe"], ["speech to text", "write down what", "turn talk into text", "transcribe"], ["transcri", "dictat", "caption"], "Transcribe listens to speech and writes it down."),
  P("see-pictures", ["rekognition"], ["what is in a photo", "recognise faces", "recognize faces", "describe a picture"], ["face", "recogni", "image", "objects"], "Rekognition looks at a picture and says what it sees."),
  P("run-code", ["lambda"], ["run code", "without a server", "no servers", "small job"], ["code", "function", "serverless", "script"], "Lambda runs your code only when asked, so you pay nothing while it rests."),
  P("host-website", ["amplify"], ["host a website", "put my site online", "web app online", "publish my website"], ["website", "site", "hosting", "webpage"], "Amplify hosts your web app and builds it each time you save new code."),
  P("domain-name", ["route-53"], ["domain name", "web address", "my own address"], ["domain", "dns", "address"], "Route 53 is the address book that points your name to your app."),
  P("bad-traffic", ["waf"], ["bad traffic", "block attacks", "hackers attack", "bots attack"], ["attack", "hacker", "bot", "block", "firewall"], "WAF is a security wall that turns away known bad requests at the front."),
  P("flood-attack", ["shield"], ["flood of traffic", "denial of service", "ddos"], ["flood", "ddos", "overwhelm"], "Shield absorbs huge floods of fake traffic before they reach you."),
  P("strange-activity", ["guardduty"], ["strange activity", "someone broke in", "suspicious activity", "intruder"], ["suspicious", "intruder", "threat", "strange", "broke"], "GuardDuty watches for signs that someone has broken in."),
  P("encrypt-data", ["kms"], ["encrypt data", "scramble data", "lock the data"], ["encrypt", "scrambl", "key"], "KMS keeps the keys that lock and unlock your data."),
  P("who-can-do-what", ["iam"], ["who can do what", "give permission", "access rights"], ["permission", "access", "role", "allow"], "IAM decides which person or part may do which action."),
  P("know-when-broken", ["cloudwatch", "sns"], ["know when it breaks", "app is down", "alert me", "tell me when"], ["alert", "alarm", "down", "crash", "broken", "monitor"], "CloudWatch watches your app and SNS sends you a message when something goes wrong."),
  P("trace-slow", ["x-ray"], ["which part is slow", "trace a request", "find the slow part"], ["trace", "tracing", "which"], "X-Ray follows one request through every part so you can hear where it waits."),
  P("same-answers-fast", ["elasticache"], ["same question again", "database is slow", "remember answers", "speed up the database"], ["cache", "repeat", "remember", "faster"], "ElastiCache remembers recent answers so the database is asked less."),
  P("scale-table", ["dynamodb"], ["millions of users", "simple table", "store user data", "save scores"], ["table", "score", "profile", "million"], "DynamoDB is a table that stays fast at any size and needs no server."),
  P("relational-data", ["aurora", "rds"], ["relational database", "sql database", "joined tables", "postgres", "mysql"], ["sql", "relational", "postgres", "mysql", "database"], "Aurora and RDS run a classic database of joined tables for you."),
  P("reports", ["redshift"], ["big reports", "analyse sales", "analyze sales", "monthly report"], ["report", "analys", "analyz", "warehouse", "dashboard"], "Redshift is a warehouse built for big reports over lots of data."),
  P("many-steps", ["step-functions"], ["many steps", "one step after another", "order of steps", "workflow"], ["step", "workflow", "order", "process"], "Step Functions runs steps in order and retries a step that fails."),
  P("live-chat", ["appsync"], ["live chat", "real time", "live updates", "instant updates"], ["live", "realtime", "instant", "chat"], "AppSync keeps a live link open so updates arrive at once."),
  P("sensor-stream", ["kinesis"], ["sensor readings", "stream of data", "steady flow of events", "location every second"], ["sensor", "stream", "reading", "location", "gps"], "Kinesis carries a steady stream of readings in order."),
  P("tell-many", ["sns"], ["tell many people", "notify everyone", "push notification", "send a text"], ["notify", "notification", "broadcast", "sms", "text"], "SNS sends one message to many listeners at once."),
  P("ai-answers", ["bedrock"], ["ai answer", "chat bot", "chatbot", "smart assistant", "summarise text", "summarize text"], ["ai", "chatbot", "assistant", "summar", "generat"], "Bedrock gives your app a large AI model to answer and explain."),
  P("ai-safe", ["bedrock-guardrails"], ["ai says something harmful", "keep the ai safe", "unsafe answers", "filter ai"], ["harmful", "unsafe", "guardrail", "filter"], "Bedrock Guardrails checks what goes into and out of the AI model."),
  P("on-a-timer", ["eventbridge"], ["every night", "on a timer", "every hour", "schedule a job", "when something happens"], ["timer", "schedule", "nightly", "cron", "event"], "EventBridge wakes a job on a timer or when something happens."),
  P("phone-app-api", ["api-gateway"], ["phone app talks", "api for my app", "front door for requests"], ["api", "endpoint", "request"], "API Gateway is the front door that checks each request before work starts."),
  P("run-containers", ["fargate"], ["run containers", "docker", "container without servers"], ["container", "docker"], "Fargate runs containers without you looking after servers."),
  P("train-model", ["sagemaker"], ["train a model", "my own model", "machine learning"], ["train", "learning", "model"], "SageMaker is a lab for training your own machine learning model."),
];

for (const p of PROBLEMS) for (const id of p.serviceIds) if (!defaultCatalog.byId(id)) throw new Error(`Mentor problem ${p.id} names ${id}, which is not in the catalog.`);
