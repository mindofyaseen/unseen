import { z } from "zod";
import { LIMITS, enforce, visitor } from "@/server/guard";
import { json, readJson, route } from "@/server/http";
import { letterCode } from "@/server/shapes";
import { joinStudyClass } from "@/server/study";

const Body = z.object({ firstName: z.string().trim().min(1).max(40) });

/**
 * A student joins a study class with its code and a first name. The answer carries a token that
 * only this browser keeps (send it as `x-student-token`); the server stores only its hash.
 */
export const POST = route("studyClasses.join", async (request, { params }: RouteContext<"/api/study-classes/[code]/join">) => {
  const code = letterCode((await params).code);
  const { firstName } = await readJson(request, Body);
  await enforce(visitor(request), LIMITS.studyJoin);
  return json(await joinStudyClass(code, firstName), 201);
});
