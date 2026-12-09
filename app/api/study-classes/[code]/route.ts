import { z } from "zod";
import { currentUser } from "@/server/auth";
import { hasBackend } from "@/server/db";
import { LIMITS, hit } from "@/server/guard";
import { isCode } from "@/server/homework";
import { json } from "@/server/http";
import { changeStudyClass, classMastery, deleteStudyClass } from "@/server/study";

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

/** The class's mastery for its teacher: every student and topic with a stage, and a per topic count. */
export async function GET(request: Request, ctx: Ctx) {
  try {
    const t = await teacher(request, ctx);
    if ("error" in t) return t.error;
    const view = await classMastery(t.user.id, t.code);
    return view ? json(view) : json({ error: "not_found" }, 404);
  } catch (error) {
    return fail("class mastery failed", error);
  }
}

const Change = z.object({ title: z.string().trim().min(1).max(120).optional(), open: z.boolean().optional() }).refine((c) => c.title !== undefined || c.open !== undefined);

/** Rename a class, or close it to new students (joined students keep practising). */
export async function PATCH(request: Request, ctx: Ctx) {
  const parsed = Change.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_body" }, 400);
  try {
    const t = await teacher(request, ctx);
    if ("error" in t) return t.error;
    return (await changeStudyClass(t.user.id, t.code, parsed.data)) ? json({ ok: true }) : json({ error: "not_found" }, 404);
  } catch (error) {
    return fail("change study class failed", error);
  }
}

/** Delete the class with every student name and result in it. */
export async function DELETE(request: Request, ctx: Ctx) {
  try {
    const t = await teacher(request, ctx);
    if ("error" in t) return t.error;
    const deleted = await deleteStudyClass(t.user.id, t.code);
    return deleted ? json({ deleted }) : json({ error: "not_found" }, 404);
  } catch (error) {
    return fail("delete study class failed", error);
  }
}
