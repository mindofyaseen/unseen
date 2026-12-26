import { z } from "zod";
import { requireTeacher } from "@/server/auth";
import { createClassroom } from "@/server/classroom";
import { LIMITS, enforce } from "@/server/guard";
import { DOC_BODY, json, readJson, route } from "@/server/http";
import { Title } from "@/server/shapes";

const Body = z.object({ title: Title, doc: z.unknown() });

/** A signed-in teacher starts a live class and gets the 6 digit code plus their own signal channel. */
export const POST = route("classrooms.create", async (request) => {
  const user = await requireTeacher(request);
  const body = await readJson(request, Body, { maxBytes: DOC_BODY });
  await enforce(`user:${user.id}`, LIMITS.classCreate);
  return json(await createClassroom(user.id, body), 201);
});
