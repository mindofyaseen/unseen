import { z } from "zod";
import { createJob, publicJob } from "@/server/ai/jobs";
import { currentUser } from "@/server/auth";
import { LIMITS, enforce, visitor, withEnvMax } from "@/server/guard";
import { json, readJson, route } from "@/server/http";
import { UploadKey } from "@/server/media";

const Body = z.object({
  imageKey: UploadKey,
  hint: z.string().max(500).optional(),
});

/** Start a Photo to Tactile job. Then call /extract and /check (ADR-004). */
export const POST = route("jobs.create", async (request) => {
  const body = await readJson(request, Body);
  const requester = visitor(request);
  await enforce(requester, withEnvMax(LIMITS.aiJob, "UNSEEN_AI_JOBS_PER_DAY"));
  // A photo needs no account, so a fault of the sign-in service must not stop it.
  const teacher = await currentUser(request).catch(() => null);
  const ownerId = teacher?.id ?? null;
  return json(publicJob(await createJob({ requester, ownerId, ...body })), 201);
});
