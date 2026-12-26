import { LIMITS, enforce, visitor } from "@/server/guard";
import { readAssignment } from "@/server/homework";
import { json, route } from "@/server/http";
import { letterCode } from "@/server/shapes";

/** A student opens an assignment by its six character code. The answer key is never sent. */
export const GET = route(
  "assignments.read",
  async (request, { params }: RouteContext<"/api/assignments/[code]">) => {
    const code = letterCode((await params).code);
    await enforce(visitor(request), LIMITS.assignmentRead);
    return json(await readAssignment(code));
  },
);
