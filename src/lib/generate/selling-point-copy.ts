import { isStyleBoilerplateCaption, captionSpecText } from "@/lib/generate/info-shots";
import { matchSelectedStyle } from "@/lib/generate/scene-style";
import { normalizePosterCopy } from "@/lib/poster/copy";

/**
 * Four layers for the 核心卖点 plate.
 * title1 and title2 are both kept. A comma is not a place to drop the rest of the title.
 * Each bottom point is a bold main word plus one smaller line.
 */
export interface SellingPointLayers {
  series: string;
  title1: string;
  title2: string;
  dek: string;
  points: [
    { main: string; sub: string },
    { main: string; sub: string },
    { main: string; sub: string },
  ];
}

export interface SellingPointWriteRequest {
  image: Buffer;
  script: "zh" | "en";
  productTitle?: string;
  /** Spec text or a product description. One basis for the four layers, not the caption itself. */
  basis?: string;
}

const ONLY_COLOR = /^(浅色|深色|红色|橙色|黄色|绿色|蓝色|紫色|粉色|白色|黑色|灰色|棕色|米色|金色|银色|浅色外观|红色外观|外观|red look|light look|white|black|red|gold|silver)$/i;
const UNSEEN = /保湿|美白|祛斑|抗皱|抗菌|消炎|SPF|认证|专利|certified|\bFDA\b|\bISO\b|\bSGS\b|CE认证|\d/i;
const SHOT_OR_STYLE = /^(核心卖点|卖点|selling points?|product in .+ style|纯白底|温馨家|暗调高级|奢华风|户外自然|赛博朋克|画布风|卡通风|信息图|场景图|模特图|多角度)$/i;

function clean(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/^["“”'「」]+|["“”'「」]+$/g, "") : "";
}

function fieldOk(value: string, productTitle: string): boolean {
  if (value.length < 2) return false;
  if (UNSEEN.test(value) || ONLY_COLOR.test(value) || SHOT_OR_STYLE.test(value)) return false;
  if (isStyleBoilerplateCaption(value) || matchSelectedStyle(value)) return false;
  const title = productTitle.trim();
  if (title && value === title) return false;
  return true;
}

/**
 * Vision output is qualified only when every layer is present and each line
 * describes something other than a bare name, a bare color, a number, or a claim
 * the photo cannot show. User-typed poster copy does not pass through this.
 */
export function qualifySellingPointLayers(
  raw: unknown,
  productTitle = "",
): SellingPointLayers | null {
  const parsed = parseSellingPointLayers(raw);
  if (!parsed) return null;
  const fields = [
    parsed.series,
    parsed.title1,
    parsed.title2,
    parsed.dek,
    ...parsed.points.flatMap((point) => [point.main, point.sub]),
  ];
  if (fields.some((field) => !fieldOk(field, productTitle))) return null;
  return parsed;
}

export function parseSellingPointLayers(raw: unknown): SellingPointLayers | null {
  let record: Record<string, unknown> | null = null;
  if (typeof raw === "string") {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    try {
      const parsed = JSON.parse(raw.slice(start, end + 1)) as unknown;
      if (!parsed || typeof parsed !== "object") return null;
      record = parsed as Record<string, unknown>;
    } catch {
      return null;
    }
  } else if (raw && typeof raw === "object") {
    record = raw as Record<string, unknown>;
  }
  if (!record) return null;
  const points = Array.isArray(record.points) ? record.points : [];
  if (points.length < 3) return null;
  const mapped = points.slice(0, 3).map((point) => {
    const row = point && typeof point === "object" ? point as Record<string, unknown> : {};
    return { main: clean(row.main), sub: clean(row.sub) };
  });
  const layers = {
    series: clean(record.series),
    title1: clean(record.title1),
    title2: clean(record.title2),
    dek: clean(record.dek),
    points: mapped as SellingPointLayers["points"],
  };
  if (!layers.series || !layers.title1 || !layers.title2 || !layers.dek) return null;
  if (layers.points.some((point) => !point.main || !point.sub)) return null;
  return layers;
}

/**
 * Keep both title lines. A comma splits the line only when the text after it is kept.
 * Otherwise the characters are divided in half and nothing is dropped.
 */
export function splitSellingTitle(title: string): [string, string] | null {
  const trimmed = title.trim();
  if (!trimmed) return null;
  const lines = trimmed.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines.length >= 2) return [lines[0], lines.slice(1).join("")];
  const comma = trimmed.match(/^(.+[，,])(\s*\S.*)$/);
  if (comma) return [comma[1].trim(), comma[2].trim()];
  const chars = Array.from(trimmed);
  if (chars.length < 2) return null;
  const mid = Math.ceil(chars.length / 2);
  return [chars.slice(0, mid).join(""), chars.slice(mid).join("")];
}

/** Poster fields the merchant already filled. Incomplete copy is not a layout. */
export function layersFromPosterFields(poster: unknown): SellingPointLayers | null {
  const record = poster && typeof poster === "object" ? poster as { copy?: unknown } : {};
  const copy = normalizePosterCopy(record.copy);
  const title = splitSellingTitle(copy.title);
  if (!copy.series || !title || !copy.dek || copy.tags.length < 3) return null;
  const points = copy.tags.slice(0, 3).map((tag) => ({ main: tag.en.trim(), sub: tag.cn.trim() }));
  if (points.some((point) => !point.main || !point.sub)) return null;
  return {
    series: copy.series,
    title1: title[0],
    title2: title[1],
    dek: copy.dek,
    points: points as SellingPointLayers["points"],
  };
}

export function sellingPointBasis(input: {
  specText?: string | null;
  baseStyle?: string | null;
}): string {
  const parts: string[] = [];
  const spec = captionSpecText(input.specText ?? "");
  if (spec) parts.push(spec);
  const style = input.baseStyle?.trim() ?? "";
  if (style && !isStyleBoilerplateCaption(style) && !matchSelectedStyle(style)) parts.push(style);
  return parts.join("\n");
}

export function sellingPointScript(parts: Array<string | null | undefined>): "zh" | "en" {
  const blob = parts.filter((part): part is string => typeof part === "string").join("\n");
  if (/[\u3400-\u9fff]/.test(blob)) return "zh";
  if (/[A-Za-z]/.test(blob)) return "en";
  return "zh";
}

/**
 * What the pack does when vision cannot qualify four layers, including the one retry.
 * The unlettered plate is not stored as a success. The failure is not "the poster
 * switch is off". The shot debit is reversed by the same failure path as any other
 * shot that cannot be stored.
 */
export const SELLING_POINT_COPY_UNQUALIFIED = "selling_point_copy_unqualified";
