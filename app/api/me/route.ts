import { z } from "zod";
import { currentUser } from "@/server/auth";
import { hasBackend } from "@/server/db";
import { LIMITS, hit } from "@/server/guard";
import { json } from "@/server/http";
import { deleteAccount, exportMyData } from "@/server/privacy";

export const dynamic = "force-dynamic";
export const maxDuration = 20;

/** Privacy (ADR-023): GET exports everything the signed-in teacher's account holds, as JSON. */
export async function GET(request: Request) {
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  const user = await currentUser(request);
  if (!user) return json({ error: "sign_in_required" }, 401);
  try {
    const { allowed } = await hit(`user:${user.id}`, LIMITS.privacyRequest);
    if (!allowed) return json({ error: "rate_limited" }, 429);
    const data = await exportMyData(user.id);
    return json({ account: { id: user.id, email: user.email ?? null }, ...data });
  } catch (error) {
    console.error(JSON.stringify({ msg: "data export failed", error: String(error).slice(0, 200) }));
    return json({ error: "unavailable" }, 503);
  }
}

const Confirm = z.object({ confirm: z.literal("delete my account") });

/**
 * DELETE removes the signed-in teacher's account and everything it owns, at once and for good.
 * The body must be `{ "confirm": "delete my account" }` so it cannot happen by accident.
 */
export async function DELETE(request: Request) {
  if (!hasBackend()) return json({ error: "unavailable" }, 503);
  const user = await currentUser(request);
  if (!user) return json({ error: "sign_in_required" }, 401);
  if (!Confirm.safeParse(await request.json().catch(() => null)).success) return json({ error: "confirmation_required" }, 400);
  try {
    const { allowed } = await hit(`user:${user.id}`, LIMITS.privacyRequest);
    if (!allowed) return json({ error: "rate_limited" }, 429);
    const result = await deleteAccount(user.id);
    if (!result.ok) return json({ error: result.error }, 503);
    return json({ deleted: true });
  } catch (error) {
    console.error(JSON.stringify({ msg: "account delete failed", error: String(error).slice(0, 200) }));
    return json({ error: "unavailable" }, 503);
  }
}
