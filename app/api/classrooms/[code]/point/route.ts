import { z } from "zod";
import { requireUser } from "@/server/auth";
import { pointClassroom } from "@/server/classroom";
import { LIMITS, enforce } from "@/server/guard";
import { json, readJson, route } from "@/server/http";
import { classCode } from "@/server/shapes";

type Context = RouteContext<"/api/classrooms/[code]/point">;

const Point = z.object({ at: z.tuple([z.number().finite(), z.number().finite()]) });

/** Unseen 2.0 laser pointer (1.10): the class's teacher points at a place; students hear where. */
export const POST = route("classrooms.point", async (request, { params }: Context) => {
  const code = classCode((await params).code);
  const user = await requireUser(request);
  const { at } = await readJson(request, Point);
  await enforce(`user:${user.id}`, LIMITS.classChange);
  return json(await pointClassroom(user.id, code, at));
});
