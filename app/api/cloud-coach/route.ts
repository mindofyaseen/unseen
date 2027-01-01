import { z } from "zod";
import { Concept } from "@/core/v2/cloud/catalog";
import { CloudGraph } from "@/core/v2/cloud/graph";
import { requireBudget } from "@/server/ai/budget";
import { askCoach, buildByWords, explainFix, ideaToPlan, teachBack } from "@/server/ai/cloudCoach";
import { guardrailConfig } from "@/server/ai/guardrail";
import { ApiError } from "@/server/errors";
import { LIMITS, enforce, visitor } from "@/server/guard";
import { ANSWER_MS, json, readJson, route } from "@/server/http";

export const maxDuration = 30;

const Plan = CloudGraph.refine((g) => g.nodes.length <= 30 && g.edges.length <= 60, "plan too big");
const Turn = z.object({ role: z.enum(["student", "coach"]), text: z.string().min(1).max(600) });

const Body = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("ask"), graph: Plan, question: z.string().min(1).max(300), history: z.array(Turn).max(6).default([]), missionId: z.string().max(40).optional(), rung: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(), brief: z.boolean().optional() }),
  z.object({ mode: z.literal("idea"), idea: z.string().min(1).max(300).optional(), missionId: z.string().max(40).optional() }),
  z.object({ mode: z.literal("build"), graph: Plan, words: z.string().min(1).max(300) }),
  z.object({ mode: z.literal("challenge"), before: Plan, after: Plan }),
  z.object({ mode: z.literal("teachback"), concept: Concept, words: z.string().min(1).max(600) }),
]);

/**
 * Cloud studio coach: one entry point for the AI that explains while a student builds.
 * The playground decides what is valid and what worked; the coach only explains.
 * The student's words are never stored or logged; only the outcome and the model are.
 */
export const POST = route(
  "cloud_coach",
  async (request) => {
    const deadline = Date.now() + ANSWER_MS;
    const body = await readJson(request, Body);
    if (!guardrailConfig()) throw new ApiError(503, "unavailable");
    await Promise.all([enforce(visitor(request), LIMITS.cloudCoach), requireBudget()]);
    switch (body.mode) {
      case "ask": {
        const r = await askCoach({ ...body, deadline });
        return json({ answer: r.answer, ...(r.core ? { core: r.core } : {}), outcome: r.outcome });
      }
      case "idea": {
        const r = await ideaToPlan({ idea: body.idea, missionId: body.missionId, deadline });
        return json({ title: r.title, half: r.half, full: r.full, holes: r.holes, missing: r.missing, from: r.from, missionId: r.missionId, said: r.said, outcome: r.outcome });
      }
      case "build": {
        const r = await buildByWords({ graph: body.graph, words: body.words, deadline });
        return json({ graph: r.graph, done: r.done, refused: r.refused, said: r.said, outcome: r.outcome });
      }
      case "challenge": {
        const r = await explainFix({ before: body.before, after: body.after, deadline });
        return json({ challenge: { id: r.challenge.id, title: r.challenge.title }, fixed: r.verdict.fixed, better: r.verdict.better, worse: r.verdict.worse, said: r.said, outcome: r.outcome });
      }
      case "teachback": {
        const r = await teachBack({ concept: body.concept, words: body.words, deadline });
        return json({ shown: r.shown, missing: r.missing, said: r.said, outcome: r.outcome });
      }
    }
  },
  "coach_unavailable",
);
