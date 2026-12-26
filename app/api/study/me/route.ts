import { LIMITS } from "@/server/guard";
import { json, route } from "@/server/http";
import { deleteStudentSelf, myMastery, requireStudent } from "@/server/study";

/** The student's own study class record, by the `x-student-token` header (F40): the first name, the class and every stored result with its stage. */
export const GET = route("student.read", async (request) => {
  const { id, firstName, classTitle } = await requireStudent(request, LIMITS.studyRead);
  return json({ firstName, classTitle, topics: await myMastery(id) });
});

/** The student leaves the class; their name and every result are deleted at once. */
export const DELETE = route("student.leave", async (request) => {
  const { id } = await requireStudent(request, LIMITS.studyRead);
  return json({ deleted: await deleteStudentSelf(id) });
});
