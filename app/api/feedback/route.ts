import { z } from "zod";
import { saveFeedback } from "@/server/feedback";
import { LIMITS, enforce, visitor } from "@/server/guard";
import { json, readJson, route } from "@/server/http";

const Body = z.object({
  page: z.string().max(200),
  rating: z.number().int().min(1).max(5),
  comment: z.string().max(2000).default(""),
  screenReader: z.boolean().nullable().default(null),
});

/** A note from the Help page. No account needed and nothing that names the sender is kept. */
export const POST = route("feedback.create", async (request) => {
  const body = await readJson(request, Body, { maxBytes: 4096 });
  await enforce(visitor(request), LIMITS.feedback);
  await saveFeedback(body);
  return json({ ok: true }, 201);
});
