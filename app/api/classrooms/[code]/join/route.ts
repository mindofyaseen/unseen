import { z } from "zod";
import { joinClass, joinedCookie } from "@/server/classroom";
import { json, readJson, route } from "@/server/http";
import { StudentName, classCode } from "@/server/shapes";

const Body = z.object({ name: StudentName });

/** A student joins with the code and a display name. No account needed. */
export const POST = route("classrooms.join", async (request, { params }: RouteContext<"/api/classrooms/[code]/join">) => {
  const code = classCode((await params).code);
  const { name } = await readJson(request, Body);
  const { channel, answer } = await joinClass(request, code, name);
  return json(answer, 200, { "set-cookie": joinedCookie(channel) });
});
