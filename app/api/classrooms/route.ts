import { z } from "zod";
import type { CreateResponse } from "@/lib/classroomProtocol";
import { currentUser } from "@/server/auth";
import { connectionFor, createClassroom, snapshotOf } from "@/server/classroom";
import { hasBackend } from "@/server/db";
import { LIMITS, hit } from "@/server/guard";
import { json } from "@/server/http";

export const dynamic = "force-dynamic";

const Body = z.object({ title: z.string().trim().min(1).max(200), doc: z.unknown() });

/** A signed-in teacher starts a live class and gets the 6 digit code plus their own signal channel. */
export async function POST(request: Request) {
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  const user = await currentUser(request);
  if (!user) return json({ error: "sign_in_required" }, 401);
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_body" }, 400);
  try {
    const { allowed } = await hit(`user:${user.id}`, LIMITS.classCreate);
    if (!allowed) return json({ error: "rate_limited" }, 429);
    const result = await createClassroom(user.id, parsed.data);
    if (!result.ok) return json({ error: result.error }, result.status);
    const room = result.value;
    const body: CreateResponse = { id: room.id, code: room.code, snapshot: snapshotOf(room), events: connectionFor(room.teacher_channel) };
    return json(body, 201);
  } catch (error) {
    console.error(JSON.stringify({ msg: "create classroom failed", error: String(error) }));
    return json({ error: "unavailable" }, 503);
  }
}
