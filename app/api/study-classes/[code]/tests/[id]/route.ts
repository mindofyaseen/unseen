import { requireUser } from "@/server/auth";
import { found } from "@/server/errors";
import { changeTest, deleteTest, testResults } from "@/server/exams";
import { LIMITS, enforce } from "@/server/guard";
import { json, readJson, route } from "@/server/http";
import { TitleOrOpen, letterCode, uuid } from "@/server/shapes";

type Context = RouteContext<"/api/study-classes/[code]/tests/[id]">;

/** The signed-in teacher, the class's code and the test. Every query below also asks for the owner. */
async function teacherOf(request: Request, { params }: Context) {
  const { code, id } = await params;
  const user = await requireUser(request);
  await enforce(`user:${user.id}`, LIMITS.studyRead);
  return [user.id, letterCode(code), uuid(id)] as const;
}

/** One test's results: every student who started, each task's score, done or still running. */
export const GET = route("tests.results", async (request, context: Context) => json(found(await testResults(...(await teacherOf(request, context))))));

/** Rename a test, or close it so no new student can start it (started attempts run to their deadline). */
export const PATCH = route("tests.change", async (request, context: Context) => {
  const test = await teacherOf(request, context);
  const change = await readJson(request, TitleOrOpen);
  found(await changeTest(...test, change));
  return json({ ok: true });
});

/** Delete a test with every attempt and answer. */
export const DELETE = route("tests.delete", async (request, context: Context) => json({ deleted: found(await deleteTest(...(await teacherOf(request, context)))) }));
