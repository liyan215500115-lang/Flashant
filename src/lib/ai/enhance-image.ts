import "server-only";

import path from "path";
import { readFile } from "fs/promises";
import { db } from "@/lib/db";
import { ownedStorageKeyFromReference } from "@/lib/generated-image-display";
import { getSignedGetUrl, hasS3Config, readObjectBuffer } from "@/lib/s3";
import { safeImageContentType } from "@/lib/stored-image";

export interface EnhanceImageBytes {
  buffer: Buffer;
  contentType: string;
}

const LOCAL_FILE = /^\/(?:uploads|generated)\/[A-Za-z0-9._-]+$/;

/**
 * Bytes for a product image this user owns.
 * The model never receives the original URL. Private objects are read here,
 * then sent as a base64 data URL.
 */
export async function loadEnhanceImageBytes(input: {
  userId: string;
  imageUrl?: string | null;
  productImageId?: string | null;
}): Promise<EnhanceImageBytes | null> {
  const row = await findOwnedRow(input);
  if (input.productImageId && !row) return null;

  const refs: string[] = [];
  if (row?.s3Key) refs.push(row.s3Key);
  if (row?.originalUrl) refs.push(row.originalUrl);
  if (!row && input.imageUrl) refs.push(input.imageUrl);

  const seen = new Set<string>();
  for (const ref of refs) {
    if (!ref || seen.has(ref)) continue;
    seen.add(ref);
    if (row) {
      const key = ownedStorageKeyFromReference(ref);
      if (key) {
        const stored = await readOwnedObject(key);
        if (stored) return stored;
      }
    }
    const local = localFilePath(ref);
    if (!local) continue;
    try {
      const buffer = await readFile(local);
      if (buffer.byteLength > 0) {
        return { buffer, contentType: safeImageContentType(row?.mimeType) };
      }
    } catch {
      // Try the next reference.
    }
  }
  return null;
}

export function imageDataUrl(file: EnhanceImageBytes): string | null {
  if (file.buffer.byteLength === 0 || file.buffer.byteLength > 24 * 1024 * 1024) return null;
  const type = safeImageContentType(file.contentType);
  return `data:${type};base64,${file.buffer.toString("base64")}`;
}

async function findOwnedRow(input: {
  userId: string;
  imageUrl?: string | null;
  productImageId?: string | null;
}): Promise<{ s3Key: string; originalUrl: string; mimeType: string } | null> {
  const select = { s3Key: true, originalUrl: true, mimeType: true } as const;
  if (input.productImageId) {
    return db.productImage.findFirst({
      where: { id: input.productImageId, project: { userId: input.userId } },
      select,
    });
  }
  const imageUrl = input.imageUrl?.trim();
  if (!imageUrl) return null;
  const key = ownedStorageKeyFromReference(imageUrl);
  return db.productImage.findFirst({
    where: {
      project: { userId: input.userId },
      OR: [
        { originalUrl: imageUrl },
        ...(key ? [{ s3Key: key }] : []),
      ],
    },
    select,
  });
}

async function readOwnedObject(key: string): Promise<EnhanceImageBytes | null> {
  try {
    const file = await readObjectBuffer(key);
    if (file.buffer.byteLength > 0) {
      return { buffer: file.buffer, contentType: safeImageContentType(file.contentType) };
    }
  } catch {
    // Read failed. A signed download is the next try, still on this server.
  }
  if (!hasS3Config()) return null;
  try {
    const signed = await getSignedGetUrl(key, 120);
    const res = await fetch(signed, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) return null;
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.byteLength === 0) return null;
    return { buffer, contentType: safeImageContentType(res.headers.get("content-type")) };
  } catch {
    return null;
  }
}

function localFilePath(value: string): string | null {
  const trimmed = value.trim();
  if (!LOCAL_FILE.test(trimmed) || trimmed.includes("..")) return null;
  const root = path.resolve(process.cwd(), "public");
  const abs = path.resolve(root, trimmed.slice(1));
  if (abs !== root && !abs.startsWith(root + path.sep)) return null;
  return abs;
}
