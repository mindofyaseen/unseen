import { z } from "zod";
import { currentUser } from "@/server/auth";
import { hasBackend } from "@/server/db";
import { changeTest, deleteTest, testResults } from "@/server/exams";
import { LIMITS, hit } from "@/server/guard";
import { isCode } from "@/server/homework";
import { json } from "@/server/http";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ code: string; id: string }> };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function teacher(request: Request, ctx: Ctx) {
  if (!hasBackend()) return { error: json({ error: "unavailable" }, 503) } as const;
  const user = await currentUser(request);
  if (!user) return { error: json({ error: "sign_in_required" }, 401) } as const;
  const { code: raw, id } = await ctx.params;
  const code = raw.toUpperCase();
  if (!isCode(code) || !UUID.test(id)) return { error: json({ error: "not_found" }, 404) } as const;
  const { allowed } = await hit(`user:${user.id}`, LIMITS.studyRead);
  if (!allowed) return { error: json({ error: "rate_limited" }, 429) } as const;
  return { user, code, id } as const;
}

const fail = (msg: string, error: unknown) => {
  console.error(JSON.stringify({ msg, error: String(error).slice(0, 200) }));
  return json({ error: "unavailable" }, 503);
};

/** One test's results: every student who started, each task's score, done or still running. */
export async function GET(request: Request, ctx: Ctx) {
  try {
    const t = await teacher(request, ctx);
    if ("error" in t) return t.error;
    const view = await testResults(t.user.id, t.code, t.id);
    return view ? json(view) : json({ error: "not_found" }, 404);
  } catch (error) {
    return fail("test results failed", error);
  }
}

const Change = z.object({ title: z.string().trim().min(1).max(120).optional(), open: z.boolean().optional() }).refine((c) => c.title !== undefined || c.open !== undefined);

/** Rename a test, or close it so no new student can start it (started attempts run to their deadline). */
export async function PATCH(request: Request, ctx: Ctx) {
  const parsed = Change.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_body" }, 400);
  try {
    const t = await teacher(request, ctx);
    if ("error" in t) return t.error;
    return (await changeTest(t.user.id, t.code, t.id, parsed.data)) ? json({ ok: true }) : json({ error: "not_found" }, 404);
  } catch (error) {
    return fail("change test failed", error);
  }
}

/** Delete a test with every attempt and answer. */
export async function DELETE(request: Request, ctx: Ctx) {
  try {
    const t = await teacher(request, ctx);
    if ("error" in t) return t.error;
    const deleted = await deleteTest(t.user.id, t.code, t.id);
    return deleted ? json({ deleted }) : json({ error: "not_found" }, 404);
  } catch (error) {
    return fail("delete test failed", error);
  }
}
