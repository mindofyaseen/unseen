import { z } from "zod";
import { requireUser } from "@/server/auth";
import { LIMITS, enforce } from "@/server/guard";
import { deleteSubmissions } from "@/server/homework";
import { json, readJson, route } from "@/server/http";
import { StudentName, Uuid, letterCode } from "@/server/shapes";

const Target = z.union([z.strictObject({ id: Uuid }), z.strictObject({ studentName: StudentName })]);

/**
 * Privacy (ADR-023): the assignment's teacher deletes a student's submissions, one by id or all
 * under a first name. Body `{ id }` or `{ studentName }`. Answers `{ deleted }` (a count).
 */
export const DELETE = route("submissions.delete", async (request, { params }: RouteContext<"/api/assignments/[code]/submissions">) => {
  const code = letterCode((await params).code);
  const user = await requireUser(request);
  const target = await readJson(request, Target);
  await enforce(`user:${user.id}`, LIMITS.privacyRequest);
  return json({ deleted: await deleteSubmissions(user.id, code, target) });
});
