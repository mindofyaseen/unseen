import { z } from "zod";
import { hasBackend } from "@/server/db";
import { LIMITS, clientIp, hit, subjectFor } from "@/server/guard";
import { json } from "@/server/http";
import { IMAGE_TYPES, MAX_IMAGE_BYTES, presignImageUpload } from "@/server/media";

export const dynamic = "force-dynamic";

const Body = z.object({ contentType: z.enum(Object.keys(IMAGE_TYPES) as [keyof typeof IMAGE_TYPES, ...(keyof typeof IMAGE_TYPES)[]]) });

/** Presigned S3 POST for one diagram image. The browser uploads directly to S3 (6 MB body limit avoided). */
export async function POST(request: Request) {
  if (!hasBackend() || !process.env.UNSEEN_MEDIA_BUCKET) return json({ error: "unavailable" }, 503);
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return json({ error: "invalid_body", accepted: Object.keys(IMAGE_TYPES) }, 400);
  try {
    const { allowed } = await hit(subjectFor(clientIp(request.headers)), LIMITS.upload);
    if (!allowed) return json({ error: "rate_limited" }, 429);
    const upload = await presignImageUpload(parsed.data.contentType);
    return json({ ...upload, maxBytes: MAX_IMAGE_BYTES }, 201);
  } catch (error) {
    console.error(JSON.stringify({ msg: "presign failed", error: String(error) }));
    return json({ error: "unavailable" }, 503);
  }
}
