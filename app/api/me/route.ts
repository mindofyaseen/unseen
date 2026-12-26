import { z } from "zod";
import { requireUser } from "@/server/auth";
import { ApiError } from "@/server/errors";
import { LIMITS, enforce } from "@/server/guard";
import { json, readJson, route } from "@/server/http";
import { deleteAccount, exportMyData } from "@/server/privacy";

export const maxDuration = 30;

/** Privacy (ADR-023): GET exports everything the signed-in teacher's account holds, as JSON. */
export const GET = route("me.export", async (request) => {
  const user = await requireUser(request, { fresh: true });
  await enforce(`user:${user.id}`, LIMITS.privacyRequest);
  const account = { id: user.id, email: user.email ?? null };
  return json({ account, ...(await exportMyData(user.id)) });
});

const Confirm = z.object({ confirm: z.literal("delete my account") });

/**
 * DELETE removes the signed-in teacher's account and everything it owns, at once and for good.
 * The body must be `{ "confirm": "delete my account" }` so it cannot happen by accident.
 */
export const DELETE = route("me.delete", async (request) => {
  const user = await requireUser(request, { fresh: true });
  await readJson(request, Confirm, { invalid: new ApiError(400, "confirmation_required") });
  await enforce(`user:${user.id}`, LIMITS.privacyRequest);
  await deleteAccount(user.id);
  return json({ deleted: true });
});
