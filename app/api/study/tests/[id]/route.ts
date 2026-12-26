import { z } from "zod";
import { answerTest, finishTest, startTest } from "@/server/exams";
import { LIMITS } from "@/server/guard";
import { json, readJson, route } from "@/server/http";
import { Answer, uuid } from "@/server/shapes";
import { requireStudent } from "@/server/study";

const Body = z.discriminatedUnion("op", [
  z.object({ op: z.literal("start") }),
  z.object({ op: z.literal("answer"), practiceId: z.string().max(80), answer: Answer }),
  z.object({ op: z.literal("finish") }),
]);

/**
 * Take a test (ADR-034) with the `x-student-token` header. `start` fixes the deadline (base time plus
 * the extra time share) and returns the tasks; `answer` grades one task with the engine and keeps
 * it (scores are not told during the test); `finish` hands in and returns the spoken summary.
 */
export const POST = route("student.test", async (request, { params }: RouteContext<"/api/study/tests/[id]">) => {
  const testId = uuid((await params).id);
  const step = await readJson(request, Body);
  const { id } = await requireStudent(request, LIMITS.testAnswer);
  switch (step.op) {
    case "start":
      return json(await startTest(id, testId));
    case "answer":
      return json(await answerTest(id, testId, step.practiceId, step.answer));
    case "finish":
      return json(await finishTest(id, testId));
  }
});
