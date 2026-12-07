import { z } from "zod";
import { isClassCode } from "@/lib/classroomProtocol";
import { currentUser } from "@/server/auth";
import { classroomByCode, signal, signalsSince } from "@/server/classroom";
import { hasBackend } from "@/server/db";
import { LIMITS, clientIp, hit, subjectFor } from "@/server/guard";
import { json } from "@/server/http";

export const dynamic = "force-dynamic";

const Body = z.object({ name: z.string().trim().min(1).max(80), kind: z.enum(["found", "help", "left"]) });

/** A student tells the teacher "I found it", "I need help" or "I am leaving". */
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  const code = (await params).code;
  if (!isClassCode(code)) return json({ error: "not_found" }, 404);
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_body" }, 400);
  try {
    const { allowed } = await hit(subjectFor(clientIp(request.headers)), LIMITS.classStudent);
    if (!allowed) return json({ error: "rate_limited" }, 429);
    const room = await classroomByCode(code);
    if (!room) return json({ error: "not_found" }, 404);
    await signal(room, parsed.data.name, parsed.data.kind);
    return json({ ok: true }, 201);
  } catch (error) {
    console.error(JSON.stringify({ msg: "classroom signal failed", error: String(error) }));
    return json({ error: "unavailable" }, 503);
  }
}

/** The teacher's polling fallback: signals after ?after=<id>. */
export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  const code = (await params).code;
  if (!isClassCode(code)) return json({ error: "not_found" }, 404);
  const user = await currentUser(request);
  if (!user) return json({ error: "sign_in_required" }, 401);
  const after = Number(new URL(request.url).searchParams.get("after") ?? "0");
  try {
    const result = await signalsSince(user.id, code, Number.isSafeInteger(after) && after >= 0 ? after : 0);
    if (!result.ok) return json({ error: result.error }, result.status);
    return json({ signals: result.value });
  } catch (error) {
    console.error(JSON.stringify({ msg: "classroom signals failed", error: String(error) }));
    return json({ error: "unavailable" }, 503);
  }
}
