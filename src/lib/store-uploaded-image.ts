import "server-only";

import { hasS3Config, saveFileLocally, uploadBuffer } from "@/lib/s3";

const SERVER_IMAGE_MIME = new Set(["image/png", "image/jpeg", "image/webp"]);

async function imageBytes(file: Blob): Promise<Buffer> {
  const read = typeof file.arrayBuffer === "function"
    ? file.arrayBuffer()
    : new Response(file).arrayBuffer();
  return Buffer.from(await read);
}

/** Key prefix for brand logos stored by the same-origin upload path. */
export const BRAND_LOGO_UPLOAD_PREFIX = "brand-logos/";

/**
 * Object-key prefix for product, accessory, avatar, and manual-edit uploads.
 * Same value createUploadUrl uses, so avatars stay under products/ (or
 * S3_UPLOAD_PREFIX) instead of a new prefix.
 */
export function productUploadPrefix(): string {
  return process.env.S3_UPLOAD_PREFIX ?? "products/";
}

function normalizeUploadMime(type: string): string | null {
  const mime = type === "image/jpg" ? "image/jpeg" : type;
  return SERVER_IMAGE_MIME.has(mime) ? mime : null;
}

/**
 * Store an image without handing the browser a cross-origin PUT.
 * With S3 configured, bytes go through uploadBuffer.
 * Local dev still uses saveFileLocally.
 * Returns null when the file is not an allowed image.
 */
export async function storeUploadedImage(
  file: File,
  prefix: string,
): Promise<{ publicUrl: string; s3Key: string } | null> {
  if (hasS3Config()) {
    const mimeType = normalizeUploadMime(file.type);
    if (!mimeType) return null;
    const uploaded = await uploadBuffer(await imageBytes(file), mimeType, prefix);
    return { publicUrl: uploaded.publicUrl, s3Key: uploaded.s3Key };
  }
  if (!file.type.startsWith("image/")) return null;
  const saved = await saveFileLocally(file);
  return { publicUrl: saved.publicUrl, s3Key: saved.s3Key };
}
