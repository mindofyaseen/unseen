import { CONCEPT_LABEL, catalog as defaultCatalog, type Catalog } from "./catalog";
import { resolveNode, type CloudGraph } from "./graph";

/**
 * AWS Playground by Ear, Level 3: "Under the Hood". Until now the student used plain roles such
 * as worker, shelf and door. Here, and only when the student asks, the playground tells the real
 * AWS names and shows a small CloudFormation sketch. Asking first keeps the calm: no student is
 * flooded with names before they want them.
 */

export interface AskOptions {
  /** True only when the student asked out loud to hear the real names. */
  asked: boolean;
}

export type Refusal = { ok: false; say: string };

export interface NameReveal {
  id: string;
  role: string;
  awsName: string;
}

const NOT_ASKED = "We can keep using plain roles. Whenever you like, say: show me the real names.";

const roleLabel = (graph: CloudGraph, id: string, cat: Catalog): { role: string; name: string; serviceId?: string } | undefined => {
  const n = graph.nodes.find((x) => x.id === id);
  const r = n && resolveNode(n, cat);
  if (!r) return undefined;
  if (r.kind === "actor") return { role: "visitor", name: r.actor.name };
  return { role: CONCEPT_LABEL[r.service.concept], name: r.service.name, serviceId: r.service.id };
};

/** Maps each plain role to its AWS name, only when asked. */
export function revealNames(graph: CloudGraph, opts: AskOptions, cat: Catalog = defaultCatalog): Refusal | { ok: true; names: NameReveal[]; say: string[] } {
  if (!opts.asked) return { ok: false, say: NOT_ASKED };
  const names: NameReveal[] = [];
  for (const n of graph.nodes) {
    const r = roleLabel(graph, n.id, cat);
    if (r && r.role !== "visitor") names.push({ id: n.id, role: r.role, awsName: r.name });
  }
  const say = names.map((x) => `Your ${x.role} is called ${x.awsName}.`);
  return { ok: true, names, say: say.length ? say : ["The plan has no parts yet, only visitors."] };
}

/** A short plain summary of the plan in roles, safe to say at any time. */
export function summary(graph: CloudGraph, cat: Catalog = defaultCatalog): string[] {
  const roles = graph.nodes.map((n) => roleLabel(graph, n.id, cat)?.role).filter((r): r is string => !!r);
  const parts = roles.filter((r) => r !== "visitor");
  const lines = [`The plan has ${parts.length} part${parts.length === 1 ? "" : "s"} and ${graph.edges.length} link${graph.edges.length === 1 ? "" : "s"}.`];
  if (parts.length) lines.push(`It uses ${[...new Set(parts)].join(", ")}.`);
  const regions = graph.regions ?? ["main"];
  lines.push(regions.length === 1 ? "It lives in one region." : `It lives in ${regions.length} regions.`);
  return lines;
}

/** Real CloudFormation resource types for services that map cleanly to one resource. */
export const RESOURCE_TYPES: Readonly<Record<string, string>> = {
  lambda: "AWS::Lambda::Function",
  s3: "AWS::S3::Bucket",
  dynamodb: "AWS::DynamoDB::Table",
  sqs: "AWS::SQS::Queue",
  sns: "AWS::SNS::Topic",
  "api-gateway": "AWS::ApiGateway::RestApi",
  cloudfront: "AWS::CloudFront::Distribution",
  rds: "AWS::RDS::DBInstance",
  ec2: "AWS::EC2::Instance",
  elasticache: "AWS::ElastiCache::CacheCluster",
  "secrets-manager": "AWS::SecretsManager::Secret",
  kms: "AWS::KMS::Key",
  cognito: "AWS::Cognito::UserPool",
  "step-functions": "AWS::StepFunctions::StateMachine",
  eventbridge: "AWS::Events::EventBus",
  kinesis: "AWS::Kinesis::Stream",
  vpc: "AWS::EC2::VPC",
  cloudwatch: "AWS::CloudWatch::Alarm",
  iam: "AWS::IAM::Role",
  waf: "AWS::WAFv2::WebACL",
  efs: "AWS::EFS::FileSystem",
  ecs: "AWS::ECS::Cluster",
  cloudtrail: "AWS::CloudTrail::Trail",
  "route-53": "AWS::Route53::HostedZone",
  "elastic-load-balancing": "AWS::ElasticLoadBalancingV2::LoadBalancer",
  appsync: "AWS::AppSync::GraphQLApi",
};

const logicalId = (id: string) =>
  id
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join("") || "Part";

/**
 * A small CloudFormation sketch of the plan, as YAML text, only when asked. Each resource has its
 * real type. Properties are left out on purpose, so the sketch teaches the shape and is not meant
 * to deploy as it is. Parts with no clean single resource become notes.
 */
export function cloudFormationSnippet(graph: CloudGraph, opts: AskOptions, cat: Catalog = defaultCatalog): Refusal | { ok: true; yaml: string; notes: string[] } {
  if (!opts.asked) return { ok: false, say: "We can stay with plain roles. When you want to see the template, say: show me the template." };
  const lines = ["AWSTemplateFormatVersion: '2010-09-09'", "Description: A teaching sketch from AWS Playground by Ear. Properties are left out.", "Resources:"];
  const notes: string[] = [];
  const used = new Set<string>();
  for (const n of graph.nodes) {
    const r = roleLabel(graph, n.id, cat);
    if (!r?.serviceId) continue;
    const type = RESOURCE_TYPES[r.serviceId];
    if (!type) {
      notes.push(`${r.name} has no single clean resource here, so it stays a note.`);
      continue;
    }
    let id = logicalId(n.id);
    while (used.has(id)) id += "Copy";
    used.add(id);
    lines.push(`  ${id}:`, `    Type: ${type}`, `    # The ${r.role}, called ${r.name}.`);
  }
  if (lines.length === 3) lines.push("  # No parts with a clean resource yet.");
  for (const note of notes) lines.push(`# Note: ${note}`);
  return { ok: true, yaml: lines.join("\n") + "\n", notes };
}

export interface ExamScenario {
  id: string;
  scenario: string;
  choices: string[];
  /** Index into choices. */
  answer: number;
  explanation: string;
}

/** Five exam style questions in the spirit of a first cloud certificate. */
export const EXAM: readonly ExamScenario[] = [
  {
    id: "exam-static-site",
    scenario: "A school wants a website of plain pages that opens fast in many countries and costs almost nothing when quiet.",
    choices: ["One EC2 server running all day", "S3 for the pages with CloudFront in front", "RDS with a web page inside it"],
    answer: 1,
    explanation: "S3 keeps the pages and CloudFront keeps copies near every visitor. You pay per request, so a quiet site costs very little.",
  },
  {
    id: "exam-rush",
    scenario: "An API on Lambda slows down when a class of students all press send at once. The work does not need an instant answer.",
    choices: ["Put SQS between the API and the worker", "Move the database to another region", "Turn off CloudWatch"],
    answer: 0,
    explanation: "A queue like SQS takes every request at once and lets the worker go through them in turn, so nothing is lost in the rush.",
  },
  {
    id: "exam-secret",
    scenario: "A Lambda function needs the database password. Where should the password live?",
    choices: ["In the function code", "In a public S3 file", "In Secrets Manager, read by the function"],
    answer: 2,
    explanation: "Secrets Manager keeps the password locked and lets only allowed parts read it. Code and public files get shared.",
  },
  {
    id: "exam-region",
    scenario: "The app must keep answering even if one whole region has trouble.",
    choices: ["Add more memory to one server", "Run a copy of the app in a second region", "Add a second CloudWatch alarm"],
    answer: 1,
    explanation: "A second region is a second home. If one region goes dark, the other keeps answering.",
  },
  {
    id: "exam-who-changed",
    scenario: "A teacher asks who changed a setting in the account last week.",
    choices: ["CloudTrail", "CloudFront", "ElastiCache"],
    answer: 0,
    explanation: "CloudTrail records who did what and when in the account. CloudFront serves pages and ElastiCache remembers answers.",
  },
];

/** Checks an exam answer and gives the explanation either way. */
export function answerExam(id: string, choice: number): { correct: boolean; say: string } | undefined {
  const q = EXAM.find((x) => x.id === id);
  if (!q) return undefined;
  const correct = choice === q.answer;
  return { correct, say: `${correct ? "Yes." : `Not quite. The answer is ${q.choices[q.answer]}.`} ${q.explanation}` };
}
