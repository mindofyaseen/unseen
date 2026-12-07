import { z } from "zod";
import { currentUser } from "@/server/auth";
import { hasBackend } from "@/server/db";
import { LIMITS, hit } from "@/server/guard";
import { createAssignment } from "@/server/homework";
import { json } from "@/server/http";

export const dynamic = "force-dynamic";

const Body = z.object({
  title: z.string().trim().min(1).max(200),
  doc: z.unknown(),
  task: z.object({
    kind: z.enum(["move_landmark", "mark_points", "set_params", "connect", "free"]),
    prompt: z.string().trim().min(1).max(1000),
    target: z.record(z.string(), z.unknown()).optional(),
  }),
  dueAt: z.string().datetime().optional(),
});

/** A teacher creates a homework assignment. The server validates the task and issues the code. */
export async function POST(request: Request) {
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  const user = await currentUser(request);
  if (!user) return json({ error: "sign_in_required" }, 401);
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_body" }, 400);
  try {
    const { allowed } = await hit(`user:${user.id}`, LIMITS.assignment);
    if (!allowed) return json({ error: "rate_limited" }, 429);
    const result = await createAssignment(user.id, parsed.data);
    if (!result.ok) return json({ error: result.error }, result.status);
    return json({ id: result.id, code: result.code }, 201);
  } catch (error) {
    console.error(JSON.stringify({ msg: "create assignment failed", error: String(error) }));
    return json({ error: "unavailable" }, 503);
  }
}
