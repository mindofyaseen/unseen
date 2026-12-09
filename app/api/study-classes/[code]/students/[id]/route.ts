import { currentUser } from "@/server/auth";
import { hasBackend } from "@/server/db";
import { LIMITS, hit } from "@/server/guard";
import { isCode } from "@/server/homework";
import { json } from "@/server/http";
import { deleteStudentAsTeacher } from "@/server/study";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The teacher removes one student from their study class, with the name and every result. */
export async function DELETE(request: Request, { params }: { params: Promise<{ code: string; id: string }> }) {
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  const user = await currentUser(request);
  if (!user) return json({ error: "sign_in_required" }, 401);
  const { code: raw, id } = await params;
  const code = raw.toUpperCase();
  if (!isCode(code) || !UUID.test(id)) return json({ error: "not_found" }, 404);
  try {
    const { allowed } = await hit(`user:${user.id}`, LIMITS.privacyRequest);
    if (!allowed) return json({ error: "rate_limited" }, 429);
    const deleted = await deleteStudentAsTeacher(user.id, code, id);
    return deleted ? json({ deleted }) : json({ error: "not_found" }, 404);
  } catch (error) {
    console.error(JSON.stringify({ msg: "delete study student failed", error: String(error).slice(0, 200) }));
    return json({ error: "unavailable" }, 503);
  }
}
