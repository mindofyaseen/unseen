import { z } from "zod";
import { hasBackend } from "@/server/db";
import { LIMITS, clientIp, hit, subjectFor } from "@/server/guard";
import { isCode } from "@/server/homework";
import { json } from "@/server/http";
import { joinStudyClass } from "@/server/study";

export const dynamic = "force-dynamic";

const Body = z.object({ firstName: z.string().trim().min(1).max(40) });

/**
 * A student joins a study class with its code and a first name. The answer carries a token that
 * only this browser keeps (send it as `x-student-token`); the server stores only its hash.
 */
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  const code = (await params).code.toUpperCase();
  if (!isCode(code)) return json({ error: "not_found" }, 404);
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_body" }, 400);
  try {
    const { allowed } = await hit(subjectFor(clientIp(request.headers)), LIMITS.studyJoin);
    if (!allowed) return json({ error: "rate_limited" }, 429);
    const result = await joinStudyClass(code, parsed.data.firstName);
    if (!result.ok) return json({ error: result.error }, result.status);
    return json({ token: result.token, studentId: result.studentId, classTitle: result.classTitle }, 201);
  } catch (error) {
    console.error(JSON.stringify({ msg: "join study class failed", error: String(error).slice(0, 200) }));
    return json({ error: "unavailable" }, 503);
  }
}
