import { z } from "zod";
import { hasBackend } from "@/server/db";
import { LIMITS, clientIp, hit, subjectFor } from "@/server/guard";
import { json } from "@/server/http";
import { studentByToken, submitPractice } from "@/server/study";

export const dynamic = "force-dynamic";

const Vec = z.tuple([z.number().finite(), z.number().finite()]);
const Body = z.object({
  answer: z.object({
    cursor: Vec,
    marks: z.array(Vec).max(50),
    params: z.record(z.string().max(32), z.number().finite()),
    edges: z.array(z.tuple([z.string().max(64), z.string().max(64)])).max(100),
  }),
  /** Hints the student asked for on this attempt. Zero is needed for the attempt to count toward mastery. */
  hintsUsed: z.number().int().min(0).max(20).default(0),
});

/**
 * Grade one curriculum practice answer with the engine (F40). Without `x-student-token` nothing is
 * stored: the browser keeps its own progress. With a study class token, the best result is kept
 * for the student and their teacher.
 */
export async function POST(request: Request, { params }: { params: Promise<{ topic: string; practice: string }> }) {
  const { topic, practice } = await params;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_body" }, 400);
  const token = request.headers.get("x-student-token");
  try {
    let studentId: string | null = null;
    if (hasBackend()) {
      const { allowed } = await hit(subjectFor(clientIp(request.headers)), LIMITS.practiceSubmit);
      if (!allowed) return json({ error: "rate_limited" }, 429);
      if (token) {
        const s = await studentByToken(token);
        if (!s) return json({ error: "unknown_student" }, 401);
        studentId = s.id;
      }
    } else if (token) return json({ error: "unavailable" }, 503);
    const outcome = await submitPractice({ topicId: topic, practiceId: practice, answer: parsed.data.answer, hintsUsed: parsed.data.hintsUsed, studentId });
    if (!outcome) return json({ error: "not_found" }, 404);
    return json(outcome, studentId ? 201 : 200);
  } catch (error) {
    console.error(JSON.stringify({ msg: "practice submit failed", error: String(error).slice(0, 200) }));
    return json({ error: "unavailable" }, 503);
  }
}
