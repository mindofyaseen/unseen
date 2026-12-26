import { z } from "zod";
import { ApiError } from "@/server/errors";
import { LIMITS, enforce, visitor } from "@/server/guard";
import { json, readJson, route } from "@/server/http";
import {
  IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  presignImageUpload,
  type ImageType,
} from "@/server/media";

const accepted = Object.keys(IMAGE_TYPES) as [ImageType, ...ImageType[]];
const Body = z.object({ contentType: z.enum(accepted) });

/** Presigned S3 POST for one diagram image. The browser uploads directly to S3 (6 MB body limit avoided). */
export const POST = route("uploads.create", async (request) => {
  const { contentType } = await readJson(request, Body, {
    invalid: new ApiError(400, "invalid_body", { body: { accepted } }),
  });
  await enforce(visitor(request), LIMITS.upload);
  const upload = await presignImageUpload(contentType);
  return json({ ...upload, maxBytes: MAX_IMAGE_BYTES }, 201);
});
