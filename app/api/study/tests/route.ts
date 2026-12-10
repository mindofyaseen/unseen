import { hasBackend } from "@/server/db";
import { myTests } from "@/server/exams";
import { LIMITS, hit } from "@/server/guard";
import { json } from "@/server/http";
import { studentByToken } from "@/server/study";

export const dynamic = "force-dynamic";

/** The tests in the student's study class (ADR-034), by the `x-student-token` header. */
export async function GET(request: Request) {
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  try {
    const s = await studentByToken(request.headers.get("x-student-token") ?? "");
    if (!s) return json({ error: "not_found" }, 404);
    const { allowed } = await hit(`student:${s.id}`, LIMITS.studyRead);
    if (!allowed) return json({ error: "rate_limited" }, 429);
    return json({ tests: await myTests(s.id) });
  } catch (error) {
    console.error(JSON.stringify({ msg: "student tests failed", error: String(error).slice(0, 200) }));
    return json({ error: "unavailable" }, 503);
  }
}
