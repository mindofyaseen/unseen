import "server-only";
import { randomUUID, createHash } from "node:crypto";
import { DeleteObjectsCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import { z } from "zod";
import { mediaBucket, s3Client } from "./aws";
import { ApiError, describe } from "./errors";
import { logLine } from "./log";

/** Image types Bedrock vision models accept, mapped to their Converse format names. */
export const IMAGE_TYPES = {
  "image/png": "png",
  "image/jpeg": "jpeg",
  "image/webp": "webp",
  "image/gif": "gif",
} as const;
export type ImageType = keyof typeof IMAGE_TYPES;

/** Bedrock's per-image limit is 3.75 MB; clients resize to 2048 px first. */
export const MAX_IMAGE_BYTES = 3_750_000;

function isImageType(v: string): v is ImageType {
  return Object.hasOwn(IMAGE_TYPES, v);
}

/** A presigned POST that only accepts one image of the declared type and size. */
export async function presignImageUpload(contentType: ImageType): Promise<{ key: string; url: string; fields: Record<string, string> }> {
  const day = new Date().toISOString().slice(0, 10);
  const key = `uploads/${day}/${randomUUID()}.${IMAGE_TYPES[contentType]}`;
  const { url, fields } = await createPresignedPost(s3Client(), {
    Bucket: mediaBucket(),
    Key: key,
    Conditions: [
      ["content-length-range", 1, MAX_IMAGE_BYTES],
      ["eq", "$Content-Type", contentType],
    ],
    Fields: { "Content-Type": contentType },
    Expires: 300,
  });
  return { key, url, fields };
}

/** Keys we issued look exactly like this; anything else is refused before touching S3. */
export const UploadKey = z.string().regex(/^uploads\/\d{4}-\d{2}-\d{2}\/[0-9a-f-]{36}\.(png|jpeg|webp|gif)$/);
const isUploadKey = (key: string) => UploadKey.safeParse(key).success;

export interface Photo {
  bytes: Uint8Array;
  format: (typeof IMAGE_TYPES)[ImageType];
  sha256: string;
}

/** An uploaded photo, or 404 `image_not_found`: never uploaded, or deleted after its 30 days. */
export async function readImage(key: string): Promise<Photo> {
  const missing = new ApiError(404, "image_not_found");
  if (!isUploadKey(key)) throw missing;
  const obj = await s3Client()
    .send(new GetObjectCommand({ Bucket: mediaBucket(), Key: key }))
    .catch((error: unknown) => {
      throw isMissing(error) ? missing : error;
    });
  // The upload form holds uploads to these two rules already.
  const type = obj.ContentType ?? "";
  if (!isImageType(type) || (obj.ContentLength ?? 0) > MAX_IMAGE_BYTES) throw missing;
  const bytes = await obj.Body!.transformToByteArray();
  return { bytes, format: IMAGE_TYPES[type], sha256: createHash("sha256").update(bytes).digest("hex") };
}

/** S3 says there is no such object. Any other failure says nothing about the object. */
export const isMissing = (error: unknown) => (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404;

/** Deletes photos at once. One that is missed leaves with the bucket's 30 day rule. */
export async function deleteImages(keys: string[]): Promise<void> {
  const objects = [...new Set(keys)].filter(isUploadKey).map((Key) => ({ Key }));
  try {
    for (let i = 0; i < objects.length; i += 1000) {
      await s3Client().send(new DeleteObjectsCommand({ Bucket: mediaBucket(), Delete: { Objects: objects.slice(i, i + 1000), Quiet: true } }));
    }
  } catch (error) {
    console.error(logLine({ msg: "photos not deleted", count: objects.length, ...describe(error) }));
  }
}
