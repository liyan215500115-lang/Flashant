import sharp from "sharp";

/** Long edge of a style reference before it is sent to the model. */
export const REFERENCE_MAX_EDGE = 1024;

export function bufferFromDataUrl(value: string): Buffer | null {
  const match = value.trim().match(/^data:image\/[a-z0-9.+-]+;base64,([a-z0-9+/=\s]+)$/i);
  if (!match) return null;
  const payload = match[1].replace(/\s+/g, "");
  if (payload.length < 16) return null;
  return Buffer.from(payload, "base64");
}

export function jpegDataUrl(buffer: Buffer): string {
  return `data:image/jpeg;base64,${buffer.toString("base64")}`;
}

/**
 * Downscale a reference so a phone photo does not travel as a multi-megabyte
 * data URL. The long edge is at most 1024, and the bytes are JPEG.
 */
export async function shrinkReferenceBytes(
  input: Buffer,
  maxEdge = REFERENCE_MAX_EDGE,
): Promise<{ buffer: Buffer; width: number; height: number }> {
  const buffer = await sharp(input)
    .rotate()
    .resize(maxEdge, maxEdge, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 82 })
    .toBuffer();
  const meta = await sharp(buffer).metadata();
  return { buffer, width: meta.width ?? 0, height: meta.height ?? 0 };
}

/** Shrink image data. Returns a JPEG data URL the model can accept. */
export async function shrinkReferenceDataUrl(
  dataUrl: string,
  maxEdge = REFERENCE_MAX_EDGE,
): Promise<string> {
  const raw = bufferFromDataUrl(dataUrl);
  if (!raw) return dataUrl;
  const shrunk = await shrinkReferenceBytes(raw, maxEdge);
  return jpegDataUrl(shrunk.buffer);
}
