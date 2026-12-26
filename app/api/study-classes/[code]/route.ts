import { requireUser } from "@/server/auth";
import { found } from "@/server/errors";
import { LIMITS, enforce } from "@/server/guard";
import { json, readJson, route } from "@/server/http";
import { TitleOrOpen, letterCode } from "@/server/shapes";
import { changeStudyClass, classMastery, deleteStudyClass } from "@/server/study";

type Context = RouteContext<"/api/study-classes/[code]">;

/** The signed-in teacher and the class's code. Every query below also asks for the owner. */
async function teacherOf(request: Request, { params }: Context) {
  const code = letterCode((await params).code);
  const user = await requireUser(request);
  await enforce(`user:${user.id}`, LIMITS.studyRead);
  return { owner: user.id, code };
}

/** The class's mastery for its teacher: every student and topic with a stage, and a per topic count. */
export const GET = route("studyClasses.mastery", async (request, context: Context) => {
  const { owner, code } = await teacherOf(request, context);
  return json(found(await classMastery(owner, code)));
});

/** Rename a class, or close it to new students (joined students keep practising). */
export const PATCH = route("studyClasses.change", async (request, context: Context) => {
  const { owner, code } = await teacherOf(request, context);
  const change = await readJson(request, TitleOrOpen);
  found(await changeStudyClass(owner, code, change));
  return json({ ok: true });
});

/** Delete the class with every student name and result in it. */
export const DELETE = route("studyClasses.delete", async (request, context: Context) => {
  const { owner, code } = await teacherOf(request, context);
  return json({ deleted: found(await deleteStudyClass(owner, code)) });
});
