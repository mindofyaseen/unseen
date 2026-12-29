import type { CloudEdge, CloudGraph, CloudNode } from "./graph";

/**
 * AWS Playground by Ear: three finished plans a student can walk through, build again on the
 * whiteboard or bring to a design interview. Each has a short story told in plain words. No
 * account numbers, keys or real addresses appear anywhere.
 */

export interface Blueprint {
  id: "unseen" | "ride-sharing" | "messaging";
  title: string;
  /** Short story notes, one idea each, read before the walk through. */
  story: string[];
  graph: CloudGraph;
}

const svc = (id: string, service: string, label?: string): CloudNode => (label ? { id, service, label } : { id, service });
const actor = (id: string, kind: "user" | "device", label?: string): CloudNode => (label ? { id, actor: kind, label } : { id, actor: kind });
const links = (...pairs: [string, string][]): CloudEdge[] => pairs.map(([from, to]) => ({ from, to }));

const unseen: Blueprint = {
  id: "unseen",
  title: "Unseen, the app you are using",
  story: [
    "A student opens Unseen in a browser. Amplify hosts the pages.",
    "Server functions run on Lambda and answer each request, then rest.",
    "Lessons, classes and progress live in a managed Postgres database, shown here as Aurora.",
    "When a photo of a diagram arrives, Bedrock reads it and Bedrock Guardrails checks the words first.",
    "Polly turns text into speech and S3 keeps uploaded photos and saved audio.",
    "AppSync carries live class events between a teacher and students.",
    "EventBridge wakes a clean up job on a timer. CloudWatch watches everything and SNS sends an alert email when something looks wrong.",
  ],
  graph: {
    nodes: [
      actor("student", "user", "Student"),
      svc("hosting", "amplify", "Amplify hosting"),
      svc("server", "lambda", "Server functions"),
      svc("db", "aurora", "Postgres database"),
      svc("db-password", "secrets-manager", "Database password"),
      svc("guard", "bedrock-guardrails", "Guardrails"),
      svc("ai", "bedrock", "Bedrock"),
      svc("voice", "polly", "Polly"),
      svc("files", "s3", "Photos and audio"),
      svc("live", "appsync", "Live class events"),
      svc("timer", "eventbridge", "Clean up timer"),
      svc("cleanup", "lambda", "Clean up job"),
      svc("watch", "cloudwatch", "CloudWatch"),
      svc("alert", "sns", "Alert email"),
    ],
    edges: links(
      ["student", "hosting"],
      ["hosting", "server"],
      ["hosting", "live"],
      ["server", "db"],
      ["server", "db-password"],
      ["server", "guard"],
      ["guard", "ai"],
      ["server", "voice"],
      ["server", "files"],
      ["server", "live"],
      ["server", "watch"],
      ["timer", "cleanup"],
      ["cleanup", "files"],
      ["watch", "alert"],
    ),
  },
};

const rideSharing: Blueprint = {
  id: "ride-sharing",
  title: "A ride sharing app",
  story: [
    "A rider asks for a car. A driver's phone sends its place every few seconds.",
    "WAF turns away bad traffic and Cognito checks who is calling.",
    "API Gateway takes ride requests and a Lambda worker stores them in DynamoDB.",
    "Matching waits in an SQS line, so a busy evening does not drop a request.",
    "Driver places stream through Kinesis and AppSync tells the rider where the car is.",
    "SNS sends a message when the car arrives.",
  ],
  graph: {
    nodes: [
      actor("rider", "user", "Rider"),
      actor("driver", "device", "Driver phone"),
      svc("wall", "waf"),
      svc("signin", "cognito"),
      svc("door", "api-gateway"),
      svc("rides", "lambda", "Ride worker"),
      svc("trips", "dynamodb", "Trips table"),
      svc("line", "sqs", "Matching line"),
      svc("matcher", "lambda", "Matcher"),
      svc("places", "kinesis", "Driver places"),
      svc("tracker", "lambda", "Place worker"),
      svc("live", "appsync", "Live car place"),
      svc("notify", "sns", "Arrival message"),
      svc("watch", "cloudwatch"),
    ],
    edges: links(
      ["rider", "wall"],
      ["rider", "signin"],
      ["rider", "live"],
      ["wall", "door"],
      ["door", "signin"],
      ["door", "rides"],
      ["rides", "trips"],
      ["rides", "line"],
      ["line", "matcher"],
      ["matcher", "trips"],
      ["matcher", "notify"],
      ["driver", "places"],
      ["places", "tracker"],
      ["tracker", "trips"],
      ["tracker", "live"],
      ["rides", "watch"],
    ),
  },
};

const messaging: Blueprint = {
  id: "messaging",
  title: "A messaging app",
  story: [
    "Friends sign in with Cognito and keep a live link open through AppSync.",
    "A Lambda worker saves each message in DynamoDB and AppSync passes it on at once.",
    "SNS fans a message out to an SQS line, and a second worker stores photos in S3.",
    "CloudFront hands photos back quickly from a copy near each friend.",
    "CloudTrail keeps a record of who changed any setting.",
  ],
  graph: {
    nodes: [
      actor("friend", "user", "Friend"),
      svc("wall", "waf"),
      svc("signin", "cognito"),
      svc("live", "appsync", "Live chat"),
      svc("chat", "lambda", "Chat worker"),
      svc("messages", "dynamodb", "Messages table"),
      svc("fanout", "sns", "Fan out"),
      svc("line", "sqs", "Photo line"),
      svc("photos", "lambda", "Photo worker"),
      svc("store", "s3", "Photo store"),
      svc("edge", "cloudfront"),
      svc("trail", "cloudtrail"),
      svc("watch", "cloudwatch"),
    ],
    edges: links(
      ["friend", "wall"],
      ["friend", "signin"],
      ["friend", "edge"],
      ["wall", "live"],
      ["live", "signin"],
      ["live", "chat"],
      ["chat", "messages"],
      ["chat", "fanout"],
      ["fanout", "line"],
      ["line", "photos"],
      ["photos", "store"],
      ["edge", "store"],
      ["trail", "store"],
      ["chat", "watch"],
    ),
  },
};

export const BLUEPRINTS: readonly Blueprint[] = [unseen, rideSharing, messaging];

export const blueprintById = (id: string) => BLUEPRINTS.find((b) => b.id === id);
