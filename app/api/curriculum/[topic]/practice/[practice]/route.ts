import { z } from "zod";
import { ApiError, found } from "@/server/errors";
import { LIMITS, enforce, visitor } from "@/server/guard";
import { json, readJson, route } from "@/server/http";
import { Answer } from "@/server/shapes";
import { studentOf, submitPractice } from "@/server/study";

const Body = z.object({
  answer: Answer,
  /** Hints the student asked for on this attempt. Zero is needed for the attempt to count toward mastery. */
  hintsUsed: z.number().int().min(0).max(20).default(0),
});

/**
 * Grade one curriculum practice answer with the engine (F40). Without `x-student-token` nothing is
 * stored and no database is needed: the browser keeps its own progress. With a study class token,
 * the best result is kept for the student and their teacher.
 */
export const POST = route("practice.submit", async (request, { params }: RouteContext<"/api/curriculum/[topic]/practice/[practice]">) => {
  const { topic, practice } = await params;
  const { answer, hintsUsed } = await readJson(request, Body);
  await enforce(visitor(request), LIMITS.practiceSubmit);
  const student = request.headers.has("x-student-token") ? await studentOf(request) : undefined;
  if (student === null) throw new ApiError(401, "unknown_student");
  const outcome = await submitPractice({ topicId: topic, practiceId: practice, answer, hintsUsed, studentId: student?.id ?? null });
  return json(found(outcome), student ? 201 : 200);
});
