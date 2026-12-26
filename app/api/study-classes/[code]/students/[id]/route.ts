import { requireUser } from "@/server/auth";
import { found } from "@/server/errors";
import { LIMITS, enforce } from "@/server/guard";
import { json, route } from "@/server/http";
import { letterCode, uuid } from "@/server/shapes";
import { deleteStudentAsTeacher } from "@/server/study";

/** The teacher removes one student from their study class, with the name and every result. */
export const DELETE = route("studyClasses.removeStudent", async (request, { params }: RouteContext<"/api/study-classes/[code]/students/[id]">) => {
  const { code, id } = await params;
  const user = await requireUser(request);
  await enforce(`user:${user.id}`, LIMITS.privacyRequest);
  return json({ deleted: found(await deleteStudentAsTeacher(user.id, letterCode(code), uuid(id))) });
});
