import { z } from "zod";
import { isClassCode } from "@/lib/classroomProtocol";
import { currentUser } from "@/server/auth";
import { changeClassroom, classroomByCode, snapshotOf } from "@/server/classroom";
import { hasBackend } from "@/server/db";
import { LIMITS, clientIp, hit, subjectFor } from "@/server/guard";
import { json } from "@/server/http";

export const dynamic = "force-dynamic";

/** The current state of an open class. Students poll this when the realtime socket is down. */
export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  const code = (await params).code;
  if (!isClassCode(code)) return json({ error: "not_found" }, 404);
  try {
    const { allowed } = await hit(subjectFor(clientIp(request.headers)), LIMITS.classStudent);
    if (!allowed) return json({ error: "rate_limited" }, 429);
    const room = await classroomByCode(code);
    if (!room) return json({ error: "not_found" }, 404);
    return json({ snapshot: snapshotOf(room) });
  } catch (error) {
    console.error(JSON.stringify({ msg: "classroom snapshot failed", error: String(error) }));
    return json({ error: "unavailable" }, 503);
  }
}

const Change = z
  .object({
    params: z.record(z.string().max(32), z.number().finite()).optional(),
    doc: z.unknown().optional(),
    title: z.string().trim().min(1).max(200).optional(),
    message: z.string().trim().min(1).max(200).optional(),
    end: z.literal(true).optional(),
  })
  .refine((c) => c.params || c.doc !== undefined || c.message || c.end, { message: "empty change" });

/** The class's teacher changes it: move parameters, swap the diagram, speak a message or end the class. */
export async function PATCH(request: Request, { params }: { params: Promise<{ code: string }> }) {
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  const code = (await params).code;
  if (!isClassCode(code)) return json({ error: "not_found" }, 404);
  const user = await currentUser(request);
  if (!user) return json({ error: "sign_in_required" }, 401);
  const parsed = Change.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_body" }, 400);
  try {
    const { allowed } = await hit(`user:${user.id}`, LIMITS.classChange);
    if (!allowed) return json({ error: "rate_limited" }, 429);
    const result = await changeClassroom(user.id, code, parsed.data);
    if (!result.ok) return json({ error: result.error }, result.status);
    return json({ snapshot: result.value });
  } catch (error) {
    console.error(JSON.stringify({ msg: "classroom change failed", error: String(error) }));
    return json({ error: "unavailable" }, 503);
  }
}
