import { z } from "zod";
import { EXAM_LIMITS } from "@unseen/curriculum";
import { currentUser } from "@/server/auth";
import { hasBackend } from "@/server/db";
import { createTest, listTests } from "@/server/exams";
import { LIMITS, hit } from "@/server/guard";
import { isCode } from "@/server/homework";
import { json } from "@/server/http";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ code: string }> };

async function teacher(request: Request, ctx: Ctx) {
  if (!hasBackend()) return { error: json({ error: "unavailable" }, 503) } as const;
  const user = await currentUser(request);
  if (!user) return { error: json({ error: "sign_in_required" }, 401) } as const;
  const code = (await ctx.params).code.toUpperCase();
  if (!isCode(code)) return { error: json({ error: "not_found" }, 404) } as const;
  const { allowed } = await hit(`user:${user.id}`, LIMITS.studyRead);
  if (!allowed) return { error: json({ error: "rate_limited" }, 429) } as const;
  return { user, code } as const;
}

const fail = (msg: string, error: unknown) => {
  console.error(JSON.stringify({ msg, error: String(error).slice(0, 200) }));
  return json({ error: "unavailable" }, 503);
};

/** The class's tests (ADR-034), with how many students started and finished each. */
export async function GET(request: Request, ctx: Ctx) {
  try {
    const t = await teacher(request, ctx);
    if ("error" in t) return t.error;
    return json({ tests: await listTests(t.user.id, t.code) });
  } catch (error) {
    return fail("list tests failed", error);
  }
}

const Body = z.object({
  title: z.string().trim().min(1).max(120),
  practiceIds: z.array(z.string().max(80)).min(1).max(EXAM_LIMITS.maxItems),
  minutes: z.number().int().min(1).max(EXAM_LIMITS.maxMinutes),
  extraPct: z.number().int().min(0).max(EXAM_LIMITS.maxExtraPct).default(EXAM_LIMITS.defaultExtraPct),
});

/** Make a timed test from curriculum practice tasks. Every student gets the extra time share. */
export async function POST(request: Request, ctx: Ctx) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_body" }, 400);
  try {
    const t = await teacher(request, ctx);
    if ("error" in t) return t.error;
    const made = await createTest(t.user.id, t.code, parsed.data);
    return made.ok ? json({ id: made.id }, 201) : json({ error: made.error }, made.status);
  } catch (error) {
    return fail("create test failed", error);
  }
}
