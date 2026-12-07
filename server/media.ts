import "server-only";
import { randomUUID, createHash } from "node:crypto";
import { GetObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import { mediaBucket, s3Client } from "./aws";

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

export function isImageType(v: string): v is ImageType {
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
export function isUploadKey(key: string): boolean {
  return /^uploads\/\d{4}-\d{2}-\d{2}\/[0-9a-f-]{36}\.(png|jpeg|webp|gif)$/.test(key);
}

export async function readImage(key: string): Promise<{ bytes: Uint8Array; format: (typeof IMAGE_TYPES)[ImageType]; sha256: string }> {
  if (!isUploadKey(key)) throw new Error("invalid image key");
  const bucket = mediaBucket();
  const head = await s3Client().send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
  if ((head.ContentLength ?? 0) > MAX_IMAGE_BYTES) throw new Error("image too large");
  const type = head.ContentType ?? "";
  if (!isImageType(type)) throw new Error("unsupported image type");
  const obj = await s3Client().send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  const bytes = await obj.Body!.transformToByteArray();
  return { bytes, format: IMAGE_TYPES[type], sha256: createHash("sha256").update(bytes).digest("hex") };
}
