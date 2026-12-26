import { z } from "zod";
import { requireTeacher, requireUser } from "@/server/auth";
import { LIMITS, enforce } from "@/server/guard";
import { json, readJson, route } from "@/server/http";
import { ClassTitle } from "@/server/shapes";
import { createStudyClass, listStudyClasses } from "@/server/study";

/** Study classes (F40): GET lists the signed-in teacher's classes, POST makes one and issues its code. */
export const GET = route("studyClasses.list", async (request) => {
  const user = await requireUser(request);
  await enforce(`user:${user.id}`, LIMITS.studyRead);
  return json({ classes: await listStudyClasses(user.id) });
});

const Body = z.object({ title: ClassTitle });

export const POST = route("studyClasses.create", async (request) => {
  const user = await requireTeacher(request);
  const { title } = await readJson(request, Body);
  await enforce(`user:${user.id}`, LIMITS.studyClassCreate);
  return json({ code: await createStudyClass(user.id, title) }, 201);
});
