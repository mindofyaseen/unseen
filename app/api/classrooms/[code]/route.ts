import { z } from "zod";
import { isClassCode } from "@/lib/classroomProtocol";
import { currentUserFast } from "@/server/auth";
import { changeClassroom, classroomByCode, snapshotOf } from "@/server/classroom";
import { hasBackend } from "@/server/db";
import { LIMITS, clientIp, hit, subjectFor } from "@/server/guard";
import { json } from "@/server/http";
import { deleteClassroom } from "@/server/privacy";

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
  // Server-Timing shows where the time goes (auth, lookup, write, publish) in browser dev tools.
  const t0 = performance.now();
  const laps: string[] = [];
  const lap = (name: string) => laps.push(`${name};dur=${Math.round(performance.now() - t0)}`);
  const [user, body] = await Promise.all([currentUserFast(request), request.json().catch(() => null)]);
  lap("auth");
  if (!user) return json({ error: "sign_in_required" }, 401);
  const parsed = Change.safeParse(body);
  if (!parsed.success) return json({ error: "invalid_body" }, 400);
  try {
    const gate = hit(`user:${user.id}`, LIMITS.classChange).then((r) => r.allowed);
    const result = await changeClassroom(user.id, code, parsed.data, gate, lap);
    if (!result.ok) return json({ error: result.error }, result.status);
    const res = json({ snapshot: result.value });
    res.headers.set("server-timing", laps.join(", "));
    return res;
  } catch (error) {
    console.error(JSON.stringify({ msg: "classroom change failed", error: String(error) }));
    return json({ error: "unavailable" }, 503);
  }
}

/** Privacy (ADR-023): the class's teacher ends it and deletes it with every student signal. */
export async function DELETE(request: Request, { params }: { params: Promise<{ code: string }> }) {
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  const code = (await params).code;
  if (!isClassCode(code)) return json({ error: "not_found" }, 404);
  const user = await currentUserFast(request);
  if (!user) return json({ error: "sign_in_required" }, 401);
  try {
    const { allowed } = await hit(`user:${user.id}`, LIMITS.privacyRequest);
    if (!allowed) return json({ error: "rate_limited" }, 429);
    const result = await deleteClassroom(user.id, code);
    if (!result.ok) return json({ error: "not_found" }, 404);
    return json({ deleted: result.deleted });
  } catch (error) {
    console.error(JSON.stringify({ msg: "classroom delete failed", error: String(error).slice(0, 200) }));
    return json({ error: "unavailable" }, 503);
  }
}
