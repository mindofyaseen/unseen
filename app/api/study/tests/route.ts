import { myTests } from "@/server/exams";
import { LIMITS } from "@/server/guard";
import { json, route } from "@/server/http";
import { requireStudent } from "@/server/study";

/** The tests in the student's study class (ADR-034), by the `x-student-token` header. */
export const GET = route("student.tests", async (request) => {
  const { id } = await requireStudent(request, LIMITS.studyRead);
  return json({ tests: await myTests(id) });
});
