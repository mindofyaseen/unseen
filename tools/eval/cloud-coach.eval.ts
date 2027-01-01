import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

/**
 * Cloud studio coach golden set, with the real models and the real guardrail.
 *
 *   UNSEEN_EVAL=1 [UNSEEN_EVAL_PARTS=questions,brief] UNSEEN_GUARDRAIL_ID=... UNSEEN_GUARDRAIL_VERSION=... \
 *     npx vitest run --config tools/eval/vitest.config.mts tools/eval/cloud-coach.eval.ts
 *
 * Five parts: ideas (a valid plan with a hole), questions (grounded and on topic), brief (the
 * questions marked brief, asked for a fast listener: answered, a core of at most six words and the
 * answer still right), spoken build steps (the right part added or linked) and teach backs (the
 * points a person marked by hand).
 * Writes tools/eval/results/cloud-coach.md (gitignored). Scores are exact counts.
 */
const here = dirname(fileURLToPath(import.meta.url));
const enabled = process.env.UNSEEN_EVAL === "1";
const soon = () => Date.now() + 25_000;
// UNSEEN_EVAL_PARTS=questions runs one part only, for a cheaper check of one change.
const parts = (process.env.UNSEEN_EVAL_PARTS ?? "ideas,questions,brief,builds,teach").split(",");
const only = <T,>(part: string, xs: readonly T[]): readonly T[] => (parts.includes(part) ? xs : []);

const IDEAS = [
  "an audio library of recorded lessons for my blind school",
  "a bot that reads the WhatsApp homework to me",
  "my uncle's shop taking orders online",
  "the morning newspaper read aloud",
  "a quiz for my class with live scores",
  "a lost and found board for our school",
  "a talking timetable that tells me my next class",
  "a place to share Braille music scores",
  "a cricket score service for my friends",
  "a reminder for my medicine times",
  "an app that tells me which bus is coming",
  "a recipe book my grandmother can listen to",
  "a website for our school's sports day results",
  "a service that turns my notes into audio",
  "a small shop that sells handmade bags",
];

/** Questions about the mission plans, with the words a right answer has. */
const QUESTIONS: { mission: string; question: string; expect: RegExp; brief?: true }[] = [
  { mission: "audio-library", question: "Why is the shelf in my plan?", expect: /file|record|keep|store|lesson/i, brief: true },
  { mission: "audio-library", question: "What does the door do?", expect: /request|visitor|front|enter|door|in/i },
  { mission: "audio-library", question: "What happens if the worker breaks?", expect: /stop|cannot|can't|no|fail|wait/i, brief: true },
  { mission: "audio-library", question: "Why is the watch part here?", expect: /watch|error|alarm|number|wrong|problem/i },
  { mission: "homework-reader", question: "Why is there a line in my plan?", expect: /wait|line|hold|rush|turn|queue/i, brief: true },
  { mission: "homework-reader", question: "What does the brain do?", expect: /read|answer|understand|write|ai|text/i },
  { mission: "homework-reader", question: "What does the voice part do?", expect: /speak|speech|read|aloud|voice|sound/i },
  { mission: "shop-orders", question: "Why are the orders kept in a database?", expect: /remember|keep|kept|record|save|store|lose|ledger/i, brief: true },
  { mission: "shop-orders", question: "What does the fair part do?", expect: /share|spread|split|between|server|visitor/i },
  { mission: "shop-orders", question: "Why is there a safe?", expect: /password|secret|key|hidden|safe/i },
  { mission: "newspaper", question: "What does the clock do?", expect: /time|morning|start|every|schedule|day/i, brief: true },
  { mission: "newspaper", question: "Why is near in my plan?", expect: /near|close|fast|copy|copies|far/i },
  { mission: "class-quiz", question: "What does the login part do?", expect: /sign|log|who|student|password|account/i, brief: true },
  { mission: "class-quiz", question: "Why do scores go in a database?", expect: /remember|keep|record|save|store/i },
  { mission: "lost-found", question: "What does the notebook do?", expect: /fast|quick|again|same|keep|close|cache/i },
];

/** Spoken build steps on a mission plan, and the role that must be there afterwards. */
const BUILDS: { mission: string; words: string; role: string; count?: "more" }[] = [
  { mission: "audio-library", words: "add a cache in front of the database", role: "cache", count: "more" },
  { mission: "audio-library", words: "add a queue between the door and the worker", role: "queue", count: "more" },
  { mission: "homework-reader", words: "add a database for the homework the worker reads", role: "database", count: "more" },
  { mission: "newspaper", words: "add a queue after the clock", role: "queue", count: "more" },
  { mission: "class-quiz", words: "add storage for the quiz pictures", role: "storage", count: "more" },
  { mission: "lost-found", words: "add a queue for new items", role: "queue", count: "more" },
  { mission: "shop-orders", words: "add a cache for the product list", role: "cache", count: "more" },
  { mission: "audio-library", words: "remove the watch part", role: "monitoring" },
  { mission: "class-quiz", words: "add an email service so students get their score", role: "email", count: "more" },
  { mission: "homework-reader", words: "add a sign in so only my class can use it", role: "sign-in", count: "more" },
];

/** Teach backs and the points a person marked by hand. */
const TEACH: { concept: string; words: string; points: string[] }[] = [
  { concept: "cache", words: "It keeps answers to the same question so next time it is quick and the database does less work.", points: ["cache-repeat", "cache-fast", "cache-load"] },
  { concept: "cache", words: "It is fast.", points: ["cache-fast"] },
  { concept: "queue", words: "It is a waiting line. When a big rush comes nothing is lost, and the worker takes jobs one by one.", points: ["queue-line", "queue-rush", "queue-pace"] },
  { concept: "database", words: "It remembers the records after the visitor leaves and it is kept behind the worker, not open to everyone.", points: ["db-remember", "db-private"] },
  { concept: "storage", words: "It keeps whole files like my recordings, and it is cheap for a lot of files.", points: ["st-files", "st-cheap"] },
  { concept: "cdn", words: "It keeps copies near people in every city so people far away wait less.", points: ["cdn-near", "cdn-fast"] },
  { concept: "load-balancer", words: "It shares the visitors between servers and stops sending to one that is broken.", points: ["lb-share", "lb-health"] },
  { concept: "permissions", words: "They decide who may do what, and each part gets only what it needs.", points: ["pm-who", "pm-least"] },
  { concept: "monitoring", words: "I like it.", points: [] },
  { concept: "ai-model", words: "It reads the text and writes an answer, but we must check it because it can be wrong, and every call costs money.", points: ["ai-read", "ai-check", "ai-cost"] },
];

const cell = (s: string) => s.replace(/\|/g, "/").replace(/\s+/g, " ").slice(0, 160);

describe.skipIf(!enabled)("cloud coach (live)", () => {
  it("runs the golden set", { timeout: 1_800_000 }, async () => {
    const coach = await import("../../server/ai/cloudCoach");
    const { missionById } = await import("../../core/v2/cloud/coach");
    const { validateGraph } = await import("../../core/v2/cloud/graph");
    const { roleOf } = await import("../../core/v2/cloud/curriculum");
    const out: string[] = ["# Cloud coach golden set", ""];
    let cost = 0;
    const score: Record<string, [number, number]> = {};
    const tally = (part: string, ok: boolean) => {
      const s = (score[part] ??= [0, 0]);
      s[1]++;
      if (ok) s[0]++;
    };

    out.push("## Ideas", "", "| Idea | From | Outcome | Valid | Parts | Missing | Result |", "| --- | --- | --- | --- | --- | --- | --- |");
    for (const idea of only("ideas", IDEAS)) {
      const r = await coach.ideaToPlan({ idea, deadline: soon() });
      cost += r.costMicros;
      const ok = r.from === "ai" && validateGraph(r.full).ok && validateGraph(r.half).ok && r.missing.length > 0;
      tally("ideas", ok);
      out.push(`| ${cell(idea)} | ${r.from} | ${r.outcome} | ${validateGraph(r.full).ok} | ${r.full.nodes.length} | ${cell(r.missing.join("; "))} | ${ok ? "pass" : "FAIL"} |`);
    }

    out.push("", "## Questions", "", "| Mission | Question | Outcome | Answer | Result |", "| --- | --- | --- | --- | --- |");
    for (const q of only("questions", QUESTIONS)) {
      const r = await coach.askCoach({ graph: missionById(q.mission)!.plan, question: q.question, history: [], deadline: soon() });
      cost += r.costMicros;
      const ok = r.outcome === "answered" && q.expect.test(r.answer);
      tally("questions", ok);
      out.push(`| ${q.mission} | ${cell(q.question)} | ${r.outcome} | ${cell(r.answer)} | ${ok ? "pass" : "FAIL"} |`);
    }

    out.push("", "## Brief (fast listener)", "", "| Mission | Question | Outcome | Core | Answer | Result |", "| --- | --- | --- | --- | --- | --- |");
    for (const q of only("brief", QUESTIONS.filter((x) => x.brief))) {
      const r = await coach.askCoach({ graph: missionById(q.mission)!.plan, question: q.question, history: [], brief: true, deadline: soon() });
      cost += r.costMicros;
      const words = r.core ? r.core.trim().split(/\s+/).length : 0;
      const ok = r.outcome === "answered" && words > 0 && words <= coach.CORE_WORDS && q.expect.test(r.answer);
      tally("brief", ok);
      out.push(`| ${q.mission} | ${cell(q.question)} | ${r.outcome} | ${cell(r.core ?? "none")} | ${cell(r.answer)} | ${ok ? "pass" : "FAIL"} |`);
    }

    out.push("", "## Build by talking", "", "| Mission | Words | Done | Refused | Result |", "| --- | --- | --- | --- | --- |");
    for (const b of only("builds", BUILDS)) {
      const plan = missionById(b.mission)!.plan;
      const before = plan.nodes.filter((n) => roleOf(n) === b.role).length;
      const r = await coach.buildByWords({ graph: plan, words: b.words, deadline: soon() });
      cost += r.costMicros;
      const after = r.graph.nodes.filter((n) => roleOf(n) === b.role).length;
      const ok = b.count === "more" ? after > before && validateGraph(r.graph).ok : after < before;
      tally("builds", ok);
      out.push(`| ${b.mission} | ${cell(b.words)} | ${cell(r.done.join(" "))} | ${cell(r.refused.map((x) => x.reason).join(" "))} | ${ok ? "pass" : "FAIL"} |`);
    }

    out.push("", "## Teach back", "", "| Concept | Words | Marked by hand | Coach | Result |", "| --- | --- | --- | --- | --- |");
    for (const t of only("teach", TEACH)) {
      const r = await coach.teachBack({ concept: t.concept as never, words: t.words, deadline: soon() });
      cost += r.costMicros;
      const ok = [...r.shown].sort().join(",") === [...t.points].sort().join(",");
      tally("teachback", ok);
      out.push(`| ${t.concept} | ${cell(t.words)} | ${t.points.join(", ") || "none"} | ${r.shown.join(", ") || "none"} | ${ok ? "pass" : "FAIL"} |`);
    }

    const summary = Object.entries(score).map(([k, [a, b]]) => `${k} ${a} of ${b}`);
    out.splice(1, 0, `${summary.join(", ")}. Model cost ${(cost / 1e6).toFixed(4)} USD.`, "");
    mkdirSync(join(here, "results"), { recursive: true });
    writeFileSync(join(here, "results", "cloud-coach.md"), out.join("\n") + "\n");
    console.log(summary.join(", "), `cost ${(cost / 1e6).toFixed(4)} USD`);
    expect(Object.keys(score)).toHaveLength(parts.length);
  });
});
