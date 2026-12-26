import { z } from "zod";
import { EXAM_LIMITS } from "@unseen/curriculum";
import { requireUser } from "@/server/auth";
import { createTest, listTests } from "@/server/exams";
import { LIMITS, enforce } from "@/server/guard";
import { json, readJson, route } from "@/server/http";
import { ClassTitle, letterCode } from "@/server/shapes";

type Context = RouteContext<"/api/study-classes/[code]/tests">;

/** The class's tests (ADR-034), with how many students started and finished each. */
export const GET = route("tests.list", async (request, { params }: Context) => {
  const code = letterCode((await params).code);
  const user = await requireUser(request);
  await enforce(`user:${user.id}`, LIMITS.studyRead);
  return json({ tests: await listTests(user.id, code) });
});

const Body = z.object({
  title: ClassTitle,
  practiceIds: z.array(z.string().max(80)).min(1).max(EXAM_LIMITS.maxItems),
  minutes: z.number().int().min(1).max(EXAM_LIMITS.maxMinutes),
  extraPct: z.number().int().min(0).max(EXAM_LIMITS.maxExtraPct).default(EXAM_LIMITS.defaultExtraPct),
});

/** Make a timed test from curriculum practice tasks. Every student gets the extra time share. */
export const POST = route("tests.create", async (request, { params }: Context) => {
  const code = letterCode((await params).code);
  const user = await requireUser(request);
  const body = await readJson(request, Body);
  await enforce(`user:${user.id}`, LIMITS.studyRead);
  return json({ id: await createTest(user.id, code, body) }, 201);
});
