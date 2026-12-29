import { z } from "zod";
import { PredictionGate, PredictionStateSchema, type PredictionSummary } from "../neuro/prediction";

/**
 * AWS Playground by Ear: a cloud career track by ear. Thirty practice questions in the four public
 * domains of the AWS Certified Cloud Practitioner exam (CLF-C02), spoken friendly: no tables and no
 * symbols. A deterministic Leitner scheduler brings each question back by session number, never by
 * the clock, and the prediction gate records the student's guess before the answer is told.
 */

export const NOTICE =
  "This is practice only. It is not affiliated with or endorsed by AWS, and it does not certify anyone. The real exam is run by AWS.";

export const DOMAINS = ["cloud-concepts", "security-compliance", "technology-services", "billing-support"] as const;
export type Domain = (typeof DOMAINS)[number];
export const DOMAIN_LABEL: Readonly<Record<Domain, string>> = {
  "cloud-concepts": "Cloud Concepts",
  "security-compliance": "Security and Compliance",
  "technology-services": "Cloud Technology and Services",
  "billing-support": "Billing, Pricing and Support",
};

export interface TrackQuestion {
  id: string;
  domain: Domain;
  question: string;
  choices: string[];
  answer: string;
  explanation: string;
  relatedServiceIds: string[];
}

const q = (id: string, domain: Domain, question: string, choices: string[], explanation: string, related: string[] = []): TrackQuestion => ({
  id,
  domain,
  question,
  choices,
  answer: choices[0]!,
  explanation,
  relatedServiceIds: related,
});

/** The right answer is written first here; choicesOf() rotates them so it is not always first. */
const RAW: readonly TrackQuestion[] = [
  q("cc-pay-as-you-go", "cloud-concepts", "What does pay as you go mean in the AWS Cloud?", ["You pay for what you use, without long contracts", "You pay one fixed price a year for everything", "You buy servers before you use them"], "You pay for resources as you use them. When you stop using them, you stop paying."),
  q("cc-capex", "cloud-concepts", "Moving to the cloud usually trades which kind of spending?", ["Up front spending on hardware for variable spending on use", "Variable spending for up front spending on hardware", "Spending on staff for spending on buildings"], "You no longer buy hardware ahead of time. You pay for what you use as you go."),
  q("cc-region", "cloud-concepts", "What is an AWS Region?", ["A geographic area with several Availability Zones", "One single data center", "A group of edge locations for caching"], "A Region is a separate geographic area. Each Region has several isolated Availability Zones."),
  q("cc-az", "cloud-concepts", "What is an Availability Zone?", ["One or more data centers with their own power and networking inside a Region", "A country where AWS sells services", "A backup copy of your account"], "Each Availability Zone is isolated from the others in its Region. Running in more than one zone keeps an app up if one zone has trouble."),
  q("cc-high-availability", "cloud-concepts", "How can you make an application more highly available?", ["Run it in more than one Availability Zone", "Run it on one bigger server", "Turn off monitoring to save time"], "If one zone has trouble, the copies in another zone keep answering. A load balancer can spread visitors across the zones.", ["ec2", "elastic-load-balancing"]),
  q("cc-elasticity", "cloud-concepts", "What does elasticity mean in the cloud?", ["Adding and removing resources as demand changes", "Keeping the same number of servers all year", "Stretching one server to run faster"], "An elastic system grows when demand rises and shrinks when it falls. You pay only for what you need at each moment."),
  q("cc-wa-pillars", "cloud-concepts", "Which of these is a pillar of the AWS Well-Architected Framework?", ["Reliability", "Fast typing", "Office design", "Brand loyalty"], "The six pillars are operational excellence, security, reliability, performance efficiency, cost optimization and sustainability."),
  q("sc-shared-aws", "security-compliance", "Under the shared responsibility model, what is AWS responsible for?", ["Security of the cloud, such as data centers and hardware", "Your application code", "Who you give your passwords to"], "AWS secures the cloud itself. You secure what you put in the cloud, such as your data, users and settings."),
  q("sc-shared-customer", "security-compliance", "Under the shared responsibility model, which task belongs to the customer?", ["Setting who may use their data with IAM permissions", "Guarding the doors of AWS data centers", "Replacing broken disks in AWS hardware"], "Customers decide who can reach their data and how it is set up. AWS looks after the physical hardware and buildings.", ["iam"]),
  q("sc-least-privilege", "security-compliance", "What does least privilege mean?", ["Give each person or service only the permissions it needs", "Give everyone full access to save time", "Share one user among the whole team"], "Fewer permissions mean less harm if a user or key is misused. Add more access only when a task needs it.", ["iam"]),
  q("sc-mfa", "security-compliance", "What does multi factor authentication add to a sign in?", ["A second proof, such as a code from a device, besides the password", "A longer password", "A faster sign in with no password"], "With MFA a stolen password alone is not enough to sign in. AWS recommends MFA for the root user and other users.", ["iam"]),
  q("sc-root-user", "security-compliance", "What is the best practice for the AWS account root user?", ["Protect it with MFA and use it only for the few tasks that need it", "Use it for daily work", "Share it with the whole team"], "The root user can do everything in the account. Use IAM users or roles for daily work instead.", ["iam"]),
  q("sc-cloudtrail", "security-compliance", "Which service records who made which API call in your account?", ["AWS CloudTrail", "Amazon CloudWatch", "Amazon CloudFront"], "CloudTrail keeps a record of actions taken in your account. It helps you check who did what and when.", ["cloudtrail"]),
  q("sc-guardduty", "security-compliance", "Which service watches your account for threats, such as unusual API calls?", ["Amazon GuardDuty", "Amazon Polly", "AWS Budgets"], "GuardDuty studies logs and activity to find signs of threats. It reports findings so you can act on them.", ["guardduty"]),
  q("sc-kms", "security-compliance", "Which service creates and manages encryption keys?", ["AWS Key Management Service", "Amazon Route 53", "AWS Lambda"], "KMS lets you create and control the keys that encrypt your data. Many AWS services use KMS keys to encrypt what they store.", ["kms"]),
  q("ts-lambda", "technology-services", "You want code to run only when an event arrives, without managing servers. Which fits best?", ["AWS Lambda", "Amazon EC2", "Amazon EBS"], "Lambda runs your code when it is called and you pay for the time it runs. EC2 gives you virtual servers that you manage and pay for while they run.", ["lambda", "ec2"]),
  q("ts-ec2", "technology-services", "Which service gives you resizable virtual servers in the cloud?", ["Amazon EC2", "Amazon DynamoDB", "AWS IAM"], "EC2 lets you choose a server size and change it later. You control the operating system and what runs on it.", ["ec2"]),
  q("ts-s3", "technology-services", "Which service stores files as objects in buckets?", ["Amazon S3", "Amazon RDS", "Amazon SNS"], "S3 is object storage for files of almost any kind. It is built to keep data very durable.", ["s3"]),
  q("ts-s3-archive", "technology-services", "Which storage choice costs the least for data you keep for years and rarely read?", ["S3 Glacier Deep Archive", "S3 Standard", "Amazon ElastiCache"], "Glacier storage classes are built for archives and cost less to store. Getting the data back takes longer.", ["s3-glacier", "s3"]),
  q("ts-cloudfront", "technology-services", "How does Amazon CloudFront make a website faster for faraway visitors?", ["It keeps copies at edge locations close to them", "It makes the server processor faster", "It shrinks the database"], "CloudFront is a content delivery network. Visitors get copies from a nearby edge location instead of the far away origin.", ["cloudfront"]),
  q("ts-rds-dynamodb", "technology-services", "You need a managed relational database with tables and SQL. Which fits?", ["Amazon RDS", "Amazon DynamoDB", "Amazon S3"], "RDS runs relational engines such as PostgreSQL and MySQL for you. DynamoDB is a key value and document database with no servers to manage.", ["rds", "dynamodb"]),
  q("ts-cloudwatch", "technology-services", "Which service collects metrics and logs and can raise alarms?", ["Amazon CloudWatch", "AWS CloudTrail", "AWS Key Management Service"], "CloudWatch watches how your resources perform. CloudTrail records who did what in your account.", ["cloudwatch", "cloudtrail"]),
  q("ts-sqs", "technology-services", "Which service holds messages in a queue so parts of an app can work at their own pace?", ["Amazon SQS", "Amazon Polly", "Amazon Route 53"], "SQS keeps messages until a worker is ready for them. This lets one part of an app slow down without losing work.", ["sqs"]),
  q("bp-budgets", "billing-support", "Which tool alerts you when your spending passes an amount you set?", ["AWS Budgets", "AWS Cost Explorer", "Amazon Inspector"], "AWS Budgets lets you set a limit and sends an alert when actual or forecast costs pass it."),
  q("bp-cost-explorer", "billing-support", "Which tool shows charts of your past costs and usage so you can find trends?", ["AWS Cost Explorer", "AWS Budgets", "AWS CloudTrail"], "Cost Explorer lets you look at costs and usage over time. It can also forecast future costs."),
  q("bp-pricing-calculator", "billing-support", "Which tool estimates the cost of an architecture before you build it?", ["AWS Pricing Calculator", "AWS Artifact", "Amazon GuardDuty"], "The Pricing Calculator lets you add services and see an estimate. Nothing is built or billed while you plan."),
  q("bp-free-tier", "billing-support", "What is the AWS Free Tier?", ["Offers to try some services at no cost within set limits", "A plan where every service is always free", "A discount only for large companies"], "The Free Tier lets you try some services at no cost up to set limits. Use above those limits is billed."),
  q("bp-support-plans", "billing-support", "What do AWS Support plans offer?", ["Different levels of help, from basic to enterprise", "Free hardware for your office", "A certificate for your team"], "AWS has several Support plans with different response times and features. Basic support comes with every account."),
  q("bp-savings", "billing-support", "How can you lower the cost of a workload that runs steadily all year?", ["Commit to steady use with Savings Plans or Reserved Instances", "Use only On-Demand pricing", "Run it in more Regions"], "A one or three year commitment gives a lower price than On-Demand. On-Demand suits short or unpredictable work.", ["ec2"]),
  q("bp-spot", "billing-support", "Which EC2 pricing option uses spare capacity at a large discount but can be interrupted?", ["Spot Instances", "Dedicated Hosts", "On-Demand Instances"], "Spot Instances use spare EC2 capacity at a lower price. AWS can take them back with a short warning, so they suit work that can stop and restart.", ["ec2"]),
];

/** Rotates the choices by the question's position so the right answer moves around. Deterministic. */
export const QUESTIONS: readonly TrackQuestion[] = RAW.map((x, i) => {
  const k = i % x.choices.length;
  return { ...x, choices: [...x.choices.slice(k), ...x.choices.slice(0, k)] };
});

export const questionById = (id: string) => QUESTIONS.find((x) => x.id === id);

/** Leitner boxes 1 to 5. A question in box b comes back this many sessions later. */
export const BOX_INTERVAL: Readonly<Record<1 | 2 | 3 | 4 | 5, number>> = { 1: 1, 2: 2, 3: 4, 4: 8, 5: 16 };
/** A question at or above this box counts as mastered. */
export const MASTERED_BOX = 4;

const Card = z.strictObject({
  box: z.number().int().min(1).max(5),
  /** The session this question is due again. */
  due: z.number().int().min(1),
  seen: z.number().int().nonnegative(),
  correct: z.number().int().nonnegative(),
});
export type Card = z.infer<typeof Card>;

export const TrackStateSchema = z.strictObject({
  session: z.number().int().min(1),
  cards: z.record(z.string(), Card),
  gate: PredictionStateSchema,
});
export type TrackState = z.infer<typeof TrackStateSchema>;

export class TrackError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TrackError";
  }
}

const freshCard = (): Card => ({ box: 1, due: 1, seen: 0, correct: 0 });
const cardOf = (s: TrackState, id: string): Card => s.cards[id] ?? freshCard();
const known = (id: string): TrackQuestion => {
  const found = questionById(id);
  if (!found) throw new TrackError(`There is no practice question called ${id}.`);
  return found;
};

export const newTrack = (): TrackState => ({ session: 1, cards: {}, gate: new PredictionGate().toJSON() });
export const loadTrack = (json: string): TrackState => TrackStateSchema.parse(JSON.parse(json));
export const saveTrack = (s: TrackState): string => JSON.stringify(s);

/** Starts the next practice session. Questions become due by session number, never by the clock. */
export const nextSession = (s: TrackState): TrackState => ({ ...TrackStateSchema.parse(s), session: s.session + 1 });

/** Up to n questions due now: lowest box first, then the oldest due, then the order of the track. */
export function nextQuestions(state: TrackState, n: number = 5): TrackQuestion[] {
  const s = TrackStateSchema.parse(state);
  const due = QUESTIONS.map((question, i) => ({ question, i, card: cardOf(s, question.id) })).filter((x) => x.card.due <= s.session);
  due.sort((a, b) => a.card.box - b.card.box || a.card.due - b.card.due || a.i - b.i);
  return due.slice(0, Math.max(0, Math.floor(n))).map((x) => x.question);
}

export interface AnswerResult {
  correct: boolean;
  explanation: string;
  /** One or two short lines to speak. */
  say: string;
  state: TrackState;
}

/**
 * Records an answer. The first time, the answer is the student's prediction and the gate reveals
 * the truth after it. Later times are recall checks on the same item. Right moves the card up a
 * box, wrong sends it back to box 1, due next session.
 */
export function answer(state: TrackState, id: string, choice: string | number): AnswerResult {
  const s = TrackStateSchema.parse(state);
  const question = known(id);
  const picked = typeof choice === "number" ? question.choices[choice] : question.choices.find((c) => c.trim().toLowerCase() === choice.trim().toLowerCase());
  if (picked === undefined) throw new TrackError("Pick one of the choices.");
  const gate = new PredictionGate({ state: s.gate });
  if (gate.stage(id) === "revealed") gate.recall(id, picked);
  else {
    gate.ask({ id, kind: "choice", truth: question.answer, options: question.choices });
    gate.predict(id, picked);
    gate.reveal(id);
  }
  const correct = picked === question.answer;
  const card = cardOf(s, id);
  const box = correct ? Math.min(5, card.box + 1) : 1;
  const next: Card = { box, due: s.session + BOX_INTERVAL[box as 1 | 2 | 3 | 4 | 5], seen: card.seen + 1, correct: card.correct + (correct ? 1 : 0) };
  const say = correct ? `Right. ${question.explanation}` : `Not quite. The answer is ${question.answer}. ${question.explanation}`;
  return { correct, explanation: question.explanation, say, state: { ...s, cards: { ...s.cards, [id]: next }, gate: gate.toJSON() } };
}

export interface DomainProgress {
  domain: Domain;
  label: string;
  total: number;
  seen: number;
  mastered: number;
  /** Share of answers that were right, 0 to 1. Null before any answer. */
  accuracy: number | null;
}

export function progress(state: TrackState): DomainProgress[] {
  const s = TrackStateSchema.parse(state);
  return DOMAINS.map((domain) => {
    const cards = QUESTIONS.filter((x) => x.domain === domain).map((x) => s.cards[x.id]);
    const answered = cards.reduce((n, c) => n + (c?.seen ?? 0), 0);
    const right = cards.reduce((n, c) => n + (c?.correct ?? 0), 0);
    return {
      domain,
      label: DOMAIN_LABEL[domain],
      total: cards.length,
      seen: cards.filter((c) => c && c.seen > 0).length,
      mastered: cards.filter((c) => c && c.box >= MASTERED_BOX).length,
      accuracy: answered ? right / answered : null,
    };
  });
}

/** The prediction gate summary plus up to four spoken lines. */
export function retention(state: TrackState): { summary: PredictionSummary; say: string[] } {
  const summary = new PredictionGate({ state: TrackStateSchema.parse(state).gate }).summary();
  const pct = (x: number) => `${Math.round(x * 100)} percent`;
  const say: string[] = [`You have tried ${summary.revealed} of ${QUESTIONS.length} questions.`];
  if (summary.predictionHitRate !== null) say.push(`Your first guesses were right ${pct(summary.predictionHitRate)} of the time.`);
  if (summary.recallHitRate !== null) say.push(`On second tries you were right ${pct(summary.recallHitRate)} of the time.`);
  if (summary.retentionDelta !== null)
    say.push(summary.retentionDelta > 0 ? "You remember more than you first guessed. Spacing is working." : summary.retentionDelta < 0 ? "Some answers slipped. They will come back sooner." : "Your recall matches your first guesses.");
  return { summary, say: say.slice(0, 4) };
}
