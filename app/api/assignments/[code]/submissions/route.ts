import { z } from "zod";
import { currentUser } from "@/server/auth";
import { hasBackend } from "@/server/db";
import { LIMITS, hit } from "@/server/guard";
import { json } from "@/server/http";
import { deleteSubmissions } from "@/server/privacy";

export const dynamic = "force-dynamic";

const Target = z.union([z.object({ id: z.string().uuid() }).strict(), z.object({ studentName: z.string().trim().min(1).max(80) }).strict()]);

/**
 * Privacy (ADR-023): the assignment's teacher deletes a student's submissions, one by id or all
 * under a first name. Body `{ id }` or `{ studentName }`. Answers `{ deleted }` (a count).
 */
export async function DELETE(request: Request, { params }: { params: Promise<{ code: string }> }) {
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  const code = (await params).code;
  if (!/^[A-HJ-NP-Z2-9]{6}$/.test(code)) return json({ error: "not_found" }, 404);
  const user = await currentUser(request);
  if (!user) return json({ error: "sign_in_required" }, 401);
  const parsed = Target.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_body" }, 400);
  try {
    const { allowed } = await hit(`user:${user.id}`, LIMITS.privacyRequest);
    if (!allowed) return json({ error: "rate_limited" }, 429);
    const result = await deleteSubmissions(user.id, code, parsed.data);
    if (!result.ok) return json({ error: "not_found" }, 404);
    return json({ deleted: result.deleted });
  } catch (error) {
    console.error(JSON.stringify({ msg: "submission delete failed", error: String(error).slice(0, 200) }));
    return json({ error: "unavailable" }, 503);
  }
}
