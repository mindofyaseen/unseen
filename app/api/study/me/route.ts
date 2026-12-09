import { hasBackend } from "@/server/db";
import { LIMITS, hit } from "@/server/guard";
import { json } from "@/server/http";
import { deleteStudentSelf, myMastery, studentByToken } from "@/server/study";

export const dynamic = "force-dynamic";

/** The student's own study class record, by the `x-student-token` header (F40). */
async function student(request: Request) {
  if (!hasBackend()) return { error: json({ error: "unavailable" }, 503) } as const;
  const token = request.headers.get("x-student-token") ?? "";
  const s = await studentByToken(token);
  if (!s) return { error: json({ error: "not_found" }, 404) } as const;
  const { allowed } = await hit(`student:${s.id}`, LIMITS.studyRead);
  if (!allowed) return { error: json({ error: "rate_limited" }, 429) } as const;
  return { s } as const;
}

/** GET: the first name, the class and every stored result with its stage. */
export async function GET(request: Request) {
  try {
    const r = await student(request);
    if ("error" in r) return r.error;
    return json({ firstName: r.s.firstName, classTitle: r.s.classTitle, topics: await myMastery(r.s.id) });
  } catch (error) {
    console.error(JSON.stringify({ msg: "student mastery failed", error: String(error).slice(0, 200) }));
    return json({ error: "unavailable" }, 503);
  }
}

/** DELETE: the student leaves the class; their name and every result are deleted at once. */
export async function DELETE(request: Request) {
  try {
    const r = await student(request);
    if ("error" in r) return r.error;
    return json({ deleted: await deleteStudentSelf(r.s.id) });
  } catch (error) {
    console.error(JSON.stringify({ msg: "student self delete failed", error: String(error).slice(0, 200) }));
    return json({ error: "unavailable" }, 503);
  }
}
