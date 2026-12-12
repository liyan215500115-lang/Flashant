import { normalizePosterCopy, type PosterCopy, type PosterJob } from "@/lib/poster/copy";
import { posterLanguage } from "@/lib/poster/options";

/**
 * The accepted 核心卖点 overlay.
 * A single spec string cannot fill these layers, and this module does not invent them.
 */
export const SELLING_POINT_LAYOUT_FIELDS = [
  "series",
  "two-line title",
  "line under the title",
  "three selling points",
] as const;

export interface SellingPointLayout {
  copy: PosterCopy;
  missing: string[];
}

export function readSellingPointLayout(poster: unknown): SellingPointLayout {
  const record = poster && typeof poster === "object" ? poster as { copy?: unknown } : {};
  const copy = normalizePosterCopy(record.copy);
  const missing: string[] = [];
  if (!copy.series) missing.push("series");
  if (!copy.title) missing.push("two-line title");
  if (!copy.dek) missing.push("line under the title");
  if (copy.tags.filter((tag) => tag.en).length < 3) missing.push("three selling points");
  return { copy, missing };
}

export function sellingPointLayoutMissingReason(missing: string[]): string {
  const parts = missing.length > 0 ? missing : [...SELLING_POINT_LAYOUT_FIELDS];
  return `selling_point_layout_missing: ${parts.join(", ")}. The accepted layout needs a small series name at the top left, a two-line title, one line under the title, and three short selling points toward the bottom. A single line under the product is not drawn.`;
}

/** Full layout only. Partial copy is not turned into a one-line caption. */
export function sellingPointPosterJob(poster: unknown): PosterJob | null {
  const layout = readSellingPointLayout(poster);
  if (layout.missing.length > 0) return null;
  const market = poster && typeof poster === "object"
    ? posterLanguage((poster as { market?: unknown }).market)
    : "zh";
  return { template: "auto", market, copy: layout.copy, shotKey: "selling_points" };
}
