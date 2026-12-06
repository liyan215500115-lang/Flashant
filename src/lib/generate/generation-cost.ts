import { parseOutputEdge } from "@/lib/generate/output-size";

/**
 * Credits kept for one successful image.
 * Vega Lite is 1 at either long-side tier. Vega 1.5 Pro is 3 when the long
 * side is 1024 and 6 when it is 2048, including non-square frames.
 * A failed image is reversed, so only a success keeps this charge.
 * Engines outside the merchant studio stay at 1 credit per image.
 */
export function creditsPerSuccessfulImage(engine: string, outputSize: unknown): number {
  const edge = parseOutputEdge(outputSize);
  if (engine === "vega-lite") return 1;
  if (engine === "vega") return edge === 2048 ? 6 : 3;
  return 1;
}

export function creditsForImages(engine: string, outputSize: unknown, imageCount: number): number {
  const count = Number.isFinite(imageCount) ? Math.max(0, Math.ceil(imageCount)) : 0;
  return creditsPerSuccessfulImage(engine, outputSize) * count;
}
