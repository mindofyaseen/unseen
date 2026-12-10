import { z } from "zod";
import { hasBackend } from "@/server/db";
import { answerTest, finishTest, startTest } from "@/server/exams";
import { LIMITS, hit } from "@/server/guard";
import { json } from "@/server/http";
import { studentByToken } from "@/server/study";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const Vec = z.tuple([z.number().finite(), z.number().finite()]);
const Body = z.discriminatedUnion("op", [
  z.object({ op: z.literal("start") }),
  z.object({
    op: z.literal("answer"),
    practiceId: z.string().max(80),
    answer: z.object({
      cursor: Vec,
      marks: z.array(Vec).max(50),
      params: z.record(z.string().max(32), z.number().finite()),
      edges: z.array(z.tuple([z.string().max(64), z.string().max(64)])).max(100),
    }),
  }),
  z.object({ op: z.literal("finish") }),
]);

/**
 * Take a test (ADR-034) with the `x-student-token` header. `start` fixes the deadline (base time plus
 * the extra time share) and returns the tasks; `answer` grades one task with the engine and keeps
 * it (scores are not told during the test); `finish` hands in and returns the spoken summary.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return json({ error: "not_found" }, 404);
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_body" }, 400);
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  try {
    const s = await studentByToken(request.headers.get("x-student-token") ?? "");
    if (!s) return json({ error: "not_found" }, 404);
    const { allowed } = await hit(`student:${s.id}`, LIMITS.testAnswer);
    if (!allowed) return json({ error: "rate_limited" }, 429);
    const b = parsed.data;
    const r = b.op === "start" ? await startTest(s.id, id) : b.op === "answer" ? await answerTest(s.id, id, b.practiceId, b.answer) : await finishTest(s.id, id);
    if (!r.ok) return json({ error: r.error }, r.status);
    return json(r);
  } catch (error) {
    console.error(JSON.stringify({ msg: "test step failed", error: String(error).slice(0, 200) }));
    return json({ error: "unavailable" }, 503);
  }
}
