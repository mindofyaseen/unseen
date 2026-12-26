import { z } from "zod";
import { HOMEWORK_LIMITS, type HomeworkAction } from "@unseen/engine";
import { LIMITS, enforce, visitor } from "@/server/guard";
import { submitHomework } from "@/server/homework";
import { DOC_BODY, json, readJson, route } from "@/server/http";
import { Answer, StudentName, letterCode } from "@/server/shapes";

const Body = z.object({
  studentName: StudentName,
  answer: Answer,
  // The replay log. Its shape is checked loosely: the engine only replays it, nothing runs it.
  actions: z
    .array(z.looseObject({ t: z.number().min(0), type: z.string().max(16) }))
    .max(HOMEWORK_LIMITS.actions),
  durationMs: z.number().min(0).max(86_400_000),
});

/** A student submits. The server grades again and stores the result for the teacher. */
export const POST = route("assignments.submit", async (request, { params }: RouteContext<"/api/assignments/[code]/submit">) => {
  const code = letterCode((await params).code);
  const body = await readJson(request, Body, { maxBytes: DOC_BODY });
  await enforce(visitor(request), LIMITS.submission);
  const grade = await submitHomework(code, { ...body, actions: body.actions as unknown as HomeworkAction[] });
  return json({ grade }, 201);
});
