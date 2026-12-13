import sharp from "sharp";
import { fetchImageBuffer } from "@/lib/overlay-logo";
import { detectPeople } from "@/lib/poster/person-detect";

/**
 * True only when the generated frame actually contains a person or a limb.
 * A charging-case still life, a detector that did not load, or a fetch
 * failure is not a face. Callers must not use those frames as a portrait.
 */
export async function frameContainsPerson(url: string): Promise<boolean> {
  const trimmed = url.trim();
  if (!trimmed) return false;
  try {
    const buffer = await fetchImageBuffer(trimmed, 8_000);
    if (!buffer || buffer.length < 32) return false;
    const oriented = await sharp(buffer).rotate().ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const hit = await detectPeople({
      data: oriented.data,
      width: oriented.info.width,
      height: oriented.info.height,
      channels: oriented.info.channels,
    });
    if (hit.detector !== "ssdlite") return false;
    return hit.present;
  } catch (error) {
    console.error(`Portrait frame check failed: ${error instanceof Error ? error.message : "frame_check_failed"}`);
    return false;
  }
}
