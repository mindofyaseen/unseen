import { DrillCommand } from "@/core/v2/cloud/drill";
import { requireUser } from "@/server/auth";
import { drillClassroom } from "@/server/classroom";
import { LIMITS, enforce } from "@/server/guard";
import { json, readJson, route } from "@/server/http";
import { classCode } from "@/server/shapes";

type Context = RouteContext<"/api/classrooms/[code]/drill">;

/**
 * Outage drill (AWS Playground by Ear): the class's teacher starts one ("trigger") or calls it
 * fixed ("resolve"). Same sign-in and limit as the other teacher changes; students hear it at once.
 */
export const POST = route("classrooms.drill", async (request, { params }: Context) => {
  const code = classCode((await params).code);
  const user = await requireUser(request);
  const command = await readJson(request, DrillCommand);
  await enforce(`user:${user.id}`, LIMITS.classChange);
  return json(await drillClassroom(user.id, code, command));
});
