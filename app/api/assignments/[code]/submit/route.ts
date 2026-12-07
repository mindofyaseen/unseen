import { z } from "zod";
import { hasBackend } from "@/server/db";
import { LIMITS, clientIp, hit, subjectFor } from "@/server/guard";
import { assignmentByCode, isCode, submitHomework } from "@/server/homework";
import { json } from "@/server/http";

export const dynamic = "force-dynamic";

const Vec = z.tuple([z.number().finite(), z.number().finite()]);
const Body = z.object({
  studentName: z.string().trim().min(1).max(80),
  answer: z.object({
    cursor: Vec,
    marks: z.array(Vec).max(50),
    params: z.record(z.string(), z.number().finite()),
    edges: z.array(z.tuple([z.string().max(64), z.string().max(64)])).max(100),
  }),
  // The replay log. Shape checked loosely; it is only replayed by the engine, never executed.
  actions: z.array(z.object({ t: z.number().min(0), type: z.string().max(16) }).passthrough()).max(5000),
  durationMs: z.number().min(0).max(86_400_000),
});

/** A student submits. The server grades again and stores the result for the teacher. */
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  const code = (await params).code.toUpperCase();
  if (!isCode(code)) return json({ error: "not_found" }, 404);
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_body" }, 400);
  try {
    const { allowed } = await hit(subjectFor(clientIp(request.headers)), LIMITS.submission);
    if (!allowed) return json({ error: "rate_limited" }, 429);
    const a = await assignmentByCode(code);
    if (!a) return json({ error: "not_found" }, 404);
    if (!a.open) return json({ error: "closed" }, 409);
    const grade = await submitHomework(a, parsed.data as Parameters<typeof submitHomework>[1]);
    return json({ grade }, 201);
  } catch (error) {
    console.error(JSON.stringify({ msg: "submit failed", error: String(error) }));
    return json({ error: "unavailable" }, 503);
  }
}
