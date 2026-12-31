import type { Concept } from "../catalog";
import type { CloudEdge, CloudGraph, CloudNode } from "../graph";

/**
 * Cloud coach: six missions from school life in Pakistan. Each plan is finished and valid. The
 * coach takes out the parts in holes and the student puts them back with three hints to lean on.
 */

export interface Mission {
  id: "audio-library" | "homework-reader" | "shop-orders" | "newspaper" | "class-quiz" | "lost-found";
  title: string;
  /** Two sentences of story, read before the mission starts. */
  story: string;
  plan: CloudGraph;
  /** The roles the coach takes out: one or two. */
  holes: Concept[];
  /** Rung 1 names the problem, rung 2 the kind of part, rung 3 the part. */
  hints: [string, string, string];
}

const svc = (id: string, service: string, label?: string): CloudNode => (label ? { id, service, label } : { id, service });
const visitor = (label: string): CloudNode => ({ id: "visitor", actor: "user", label });
const links = (...pairs: [string, string][]): CloudEdge[] => pairs.map(([from, to]) => ({ from, to }));

const audioLibrary: Mission = {
  id: "audio-library",
  title: "The school audio library",
  story:
    "Teachers at a school in Lahore record every lesson so students can listen again at home. Students in Quetta and Karachi open the same recordings and should not wait long.",
  plan: {
    nodes: [
      visitor("Student"),
      svc("near", "cloudfront", "Nearby copies"),
      svc("shelf", "s3", "Recorded lessons"),
      svc("door", "api-gateway", "Library door"),
      svc("worker", "lambda", "Library worker"),
      svc("index", "dynamodb", "Lesson list"),
      svc("watch", "cloudwatch"),
    ],
    edges: links(["visitor", "near"], ["near", "shelf"], ["visitor", "door"], ["door", "worker"], ["worker", "index"], ["worker", "watch"]),
  },
  holes: ["cdn"],
  hints: [
    "Students far from Lahore wait a long time for every recording.",
    "You need a part that keeps copies of files close to every student.",
    "Put CloudFront between the student and the S3 shelf.",
  ],
};

const homeworkReader: Mission = {
  id: "homework-reader",
  title: "The WhatsApp homework reader",
  story:
    "Parents in Peshawar send a photo of the homework on WhatsApp in the evening. The app reads it, explains it in simple words and sends back a voice note for the child.",
  plan: {
    nodes: [
      visitor("Parent on WhatsApp"),
      svc("door", "api-gateway", "Message door"),
      svc("line", "sqs", "Homework line"),
      svc("worker", "lambda", "Reader worker"),
      svc("brain", "bedrock", "Explainer"),
      svc("voice", "polly", "Voice note"),
      svc("notes", "s3", "Saved voice notes"),
      svc("watch", "cloudwatch"),
    ],
    edges: links(["visitor", "door"], ["door", "line"], ["line", "worker"], ["worker", "brain"], ["worker", "voice"], ["worker", "notes"], ["worker", "watch"]),
  },
  holes: ["queue", "ai-model"],
  hints: [
    "At nine at night every parent sends homework at once and the explanations make no sense.",
    "You need a waiting line for the rush and a helper that reads and explains.",
    "Put SQS after the message door and let the worker call Bedrock.",
  ],
};

const shopOrders: Mission = {
  id: "shop-orders",
  title: "The shop's online orders",
  story:
    "A stationery shop near a school in Multan takes orders for copies and pens online before term starts. On the first day of term hundreds of parents order at once and every order must be saved.",
  plan: {
    nodes: [
      visitor("Parent"),
      svc("fair", "elastic-load-balancing", "Fair share"),
      svc("shop", "ecs", "Shop servers"),
      svc("orders", "rds", "Order book"),
      svc("safe", "secrets-manager", "Order book password"),
      svc("line", "sqs", "Receipt line"),
      svc("mailer", "lambda", "Receipt worker"),
      svc("post", "ses", "Receipt email"),
      svc("watch", "cloudwatch"),
    ],
    edges: links(
      ["visitor", "fair"],
      ["fair", "shop"],
      ["shop", "orders"],
      ["shop", "safe"],
      ["shop", "line"],
      ["line", "mailer"],
      ["mailer", "post"],
      ["shop", "watch"],
    ),
  },
  holes: ["load-balancer", "database"],
  hints: [
    "One shop server is crushed by the rush and some orders are forgotten.",
    "You need something that shares parents between servers and a place that remembers every order.",
    "Put an Elastic Load Balancer in front of the shop servers and give them an RDS order book.",
  ],
};

const newspaper: Mission = {
  id: "newspaper",
  title: "The newspaper read aloud",
  story:
    "Every morning at six a school for blind students in Islamabad wants the day's newspaper read aloud. The students listen on the bus, so the audio must be ready before seven.",
  plan: {
    nodes: [
      visitor("Student on the bus"),
      svc("clock", "eventbridge", "Six o'clock alarm"),
      svc("worker", "lambda", "Paper worker"),
      svc("brain", "bedrock", "Summary writer"),
      svc("voice", "polly", "Reader voice"),
      svc("shelf", "s3", "Morning audio"),
      svc("near", "cloudfront", "Nearby copies"),
      svc("watch", "cloudwatch"),
    ],
    edges: links(["clock", "worker"], ["worker", "brain"], ["worker", "voice"], ["voice", "shelf"], ["worker", "shelf"], ["visitor", "near"], ["near", "shelf"], ["worker", "watch"]),
  },
  holes: ["event-bus", "speech"],
  hints: [
    "Nobody starts the work in the morning and the paper never turns into sound.",
    "You need an alarm clock that wakes the worker and a voice that reads text aloud.",
    "Add EventBridge to wake the worker and Polly to speak the paper.",
  ],
};

const classQuiz: Mission = {
  id: "class-quiz",
  title: "The class quiz",
  story:
    "A science teacher in Hyderabad runs a quick quiz at the end of each class. Every student hears the next question at the same moment and the scores must be kept for the report card.",
  plan: {
    nodes: [
      visitor("Student"),
      svc("site", "amplify", "Quiz pages"),
      svc("live", "appsync", "Live questions"),
      svc("login", "cognito", "Class register"),
      svc("worker", "lambda", "Quiz worker"),
      svc("scores", "dynamodb", "Score book"),
      svc("watch", "cloudwatch"),
    ],
    edges: links(["visitor", "site"], ["site", "live"], ["site", "login"], ["live", "worker"], ["worker", "scores"], ["worker", "watch"]),
  },
  holes: ["realtime-api", "database"],
  hints: [
    "Questions reach some students late and the scores vanish after class.",
    "You need a live line to every screen and a place that remembers scores.",
    "Add AppSync between the pages and the worker and give the worker a DynamoDB score book.",
  ],
};

const lostFound: Mission = {
  id: "lost-found",
  title: "The lost and found board",
  story:
    "Students at a school in Faisalabad lose water bottles, sweaters and tiffin boxes every week. The board keeps a photo and a spoken note for each item and many students check it at break time.",
  plan: {
    nodes: [
      visitor("Student"),
      svc("site", "amplify", "Board pages"),
      svc("door", "api-gateway", "Board door"),
      svc("worker", "lambda", "Board worker"),
      svc("notebook", "elasticache", "Quick answers"),
      svc("items", "dynamodb", "Item list"),
      svc("photos", "s3", "Item photos"),
      svc("watch", "cloudwatch"),
    ],
    edges: links(["visitor", "site"], ["site", "door"], ["door", "worker"], ["worker", "notebook"], ["worker", "items"], ["worker", "photos"], ["worker", "watch"]),
  },
  holes: ["cache"],
  hints: [
    "At break time everyone asks for the same list and the board slows down.",
    "You need something that keeps recent answers close so the list is not looked up again and again.",
    "Let the board worker use ElastiCache.",
  ],
};

export const MISSIONS: readonly Mission[] = [audioLibrary, homeworkReader, shopOrders, newspaper, classQuiz, lostFound];

export const missionById = (id: string): Mission | undefined => MISSIONS.find((m) => m.id === id);

const STOP = new Set(["a", "an", "the", "of", "to", "and", "or", "in", "on", "for", "is", "it", "at", "by", "with", "so", "be", "as", "i", "my", "we", "want", "make", "app"]);
const words = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !STOP.has(w));

/** The mission whose title and story share the most words with the text. Ties keep list order. */
export function nearestMission(text: string): Mission {
  const want = new Set(words(text));
  let best = audioLibrary;
  let bestScore = 0;
  for (const m of MISSIONS) {
    const have = new Set(words(`${m.title} ${m.id} ${m.story}`));
    const score = [...want].filter((w) => have.has(w)).length;
    if (score > bestScore) {
      best = m;
      bestScore = score;
    }
  }
  return best;
}
