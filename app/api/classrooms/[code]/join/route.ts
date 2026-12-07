import { z } from "zod";
import { isClassCode, type JoinResponse } from "@/lib/classroomProtocol";
import { classroomByCode, connectionFor, signal, snapshotOf } from "@/server/classroom";
import { hasBackend } from "@/server/db";
import { LIMITS, clientIp, hit, subjectFor } from "@/server/guard";
import { json } from "@/server/http";

export const dynamic = "force-dynamic";

const Body = z.object({ name: z.string().trim().min(1).max(80) });

/** A student joins with the code and a display name. No account needed. */
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  const code = (await params).code;
  if (!isClassCode(code)) return json({ error: "not_found" }, 404);
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_body" }, 400);
  try {
    const { allowed } = await hit(subjectFor(clientIp(request.headers)), LIMITS.classJoin);
    if (!allowed) return json({ error: "rate_limited" }, 429);
    const room = await classroomByCode(code);
    if (!room) return json({ error: "not_found" }, 404);
    await signal(room, parsed.data.name, "joined");
    const body: JoinResponse = { snapshot: snapshotOf(room), events: connectionFor(room.channel) };
    return json(body);
  } catch (error) {
    console.error(JSON.stringify({ msg: "classroom join failed", error: String(error) }));
    return json({ error: "unavailable" }, 503);
  }
}
