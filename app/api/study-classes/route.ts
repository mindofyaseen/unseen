import { z } from "zod";
import { currentUser } from "@/server/auth";
import { hasBackend } from "@/server/db";
import { LIMITS, hit } from "@/server/guard";
import { json } from "@/server/http";
import { createStudyClass, listStudyClasses } from "@/server/study";

export const dynamic = "force-dynamic";

/** Study classes (F40): GET lists the signed-in teacher's classes, POST makes one and issues its code. */
export async function GET(request: Request) {
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  const user = await currentUser(request);
  if (!user) return json({ error: "sign_in_required" }, 401);
  try {
    const { allowed } = await hit(`user:${user.id}`, LIMITS.studyRead);
    if (!allowed) return json({ error: "rate_limited" }, 429);
    return json({ classes: await listStudyClasses(user.id) });
  } catch (error) {
    console.error(JSON.stringify({ msg: "list study classes failed", error: String(error).slice(0, 200) }));
    return json({ error: "unavailable" }, 503);
  }
}

const Body = z.object({ title: z.string().trim().min(1).max(120) });

export async function POST(request: Request) {
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  const user = await currentUser(request);
  if (!user) return json({ error: "sign_in_required" }, 401);
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_body" }, 400);
  try {
    const { allowed } = await hit(`user:${user.id}`, LIMITS.studyClassCreate);
    if (!allowed) return json({ error: "rate_limited" }, 429);
    const result = await createStudyClass(user.id, parsed.data.title);
    if (!result.ok) return json({ error: result.error }, result.status);
    return json({ code: result.code }, 201);
  } catch (error) {
    console.error(JSON.stringify({ msg: "create study class failed", error: String(error).slice(0, 200) }));
    return json({ error: "unavailable" }, 503);
  }
}
