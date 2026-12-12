import sharp from "sharp";
import { DEPRECATED_STYLE_PROMPTS } from "@/lib/ai/deprecated-style-prompts";
import { STYLE_PROMPTS, type StylePrompt } from "@/lib/ai/style-prompts";
import { captionSpecText, isStyleBoilerplateCaption } from "@/lib/generate/info-shots";
import { matchSelectedStyle, stripStyleEssays } from "@/lib/generate/scene-style";

/**
 * Caption for the 核心卖点 plate.
 * The user's spec text wins. Otherwise the line is a short fact already in
 * the product title or notes. Style names, shot names, and "Product in … style"
 * are never used. When no written fact remains, the caller reads a color from
 * the generated plate — that phrase does not add numbers, certifications, or efficacy.
 */
export type SellingCaptionSource = "spec" | "info" | "image";

export interface SellingCaptionPlan {
  /** Empty when the line must be read from the generated image. */
  text: string;
  source: SellingCaptionSource;
  script: "zh" | "en";
}

const CJK_LIMIT = 18;
const LATIN_LIMIT = 42;

function normalizeLabel(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ").replace(/[.。]+$/g, "");
}

function styleLabels(styles: readonly StylePrompt[]): string[] {
  const labels: string[] = [];
  for (const style of styles) labels.push(style.key, style.zh, style.en);
  return labels;
}

const EXACT_LABELS = new Set(
  [
    ...styleLabels(STYLE_PROMPTS),
    ...styleLabels(DEPRECATED_STYLE_PROMPTS),
    "selling_points",
    "核心卖点",
    "卖点",
    "selling point",
    "selling points",
    "core selling point",
    "core selling points",
    "material",
    "材质成分",
    "size",
    "尺寸参考",
    "craft",
    "制作工艺",
    "compare",
    "效果对比",
    "detail",
    "细节特写",
    "multi_angle",
    "多角度",
    "lifestyle",
    "使用场景",
    "in_use",
    "使用中",
    "flatlay",
    "平铺展示",
    "scene_atmosphere",
    "场景氛围",
    "color_variants",
    "颜色款式",
    "brand_story",
    "品牌故事",
    "gift_accessory",
    "配件赠品",
    "hero plate",
    "hero plate for captions later",
    "白底主卖点板",
    "白底主卖点板（字后叠）",
    "clean style",
    "product in clean style",
  ].map(normalizeLabel),
);

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function stripEssays(text: string, styles: readonly StylePrompt[]): string {
  let next = text;
  const variants: string[] = [];
  for (const style of styles) {
    variants.push(style.prompt, style.promptZh, style.promptFlux, style.promptFluxZh);
  }
  variants.sort((a, b) => b.length - a.length);
  for (const variant of variants) {
    const trimmed = variant.trim();
    if (trimmed.length < 48) continue;
    const pattern = trimmed.split(/\s+/).map(escapeRegExp).join("\\s+");
    next = next.replace(new RegExp(pattern, "g"), " ");
  }
  return next.replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim();
}

function isExactLabel(value: string): boolean {
  return EXACT_LABELS.has(normalizeLabel(value));
}

/** A line that opens with the shot name is the slot label, not a product fact. */
function startsWithShotName(value: string): boolean {
  const norm = normalizeLabel(value);
  const prefixes = [
    "核心卖点",
    "selling_points",
    "core selling points",
    "core selling point",
    "selling points",
    "selling point",
  ];
  return prefixes.some((prefix) => (
    norm === prefix
    || norm.startsWith(`${prefix} `)
    || norm.startsWith(`${prefix}—`)
    || norm.startsWith(`${prefix}-`)
    || norm.startsWith(`${prefix}：`)
    || norm.startsWith(`${prefix}:`)
  ));
}

function shortenFact(text: string): string {
  const first = text.split(/\r?\n|。|！|？|!|\?/)[0]?.trim() ?? "";
  if (!first) return "";
  const chars = Array.from(first);
  const limit = /[\u3400-\u9fff]/.test(first) ? CJK_LIMIT : LATIN_LIMIT;
  if (chars.length <= limit) return first;
  const joined = chars.slice(0, limit).join("");
  const breakAt = Math.max(joined.lastIndexOf(" "), joined.lastIndexOf("，"), joined.lastIndexOf(","));
  if (breakAt >= Math.floor(limit * 0.5)) return joined.slice(0, breakAt).trim();
  return joined.trim();
}

/** A written fact that can sit under the product. Style and shot labels are dropped. */
function usableFact(raw: string | null | undefined): string {
  const original = raw?.trim() ?? "";
  if (!original || isStyleBoilerplateCaption(original) || isExactLabel(original) || startsWithShotName(original)) return "";
  let text = stripEssays(stripStyleEssays(original), DEPRECATED_STYLE_PROMPTS);
  text = text.replace(/^[\s,，.。:：\-—]+|[\s,，.。:：\-—]+$/g, "").trim();
  const strippedEssay = Boolean(matchSelectedStyle(original)) || text.length < original.length * 0.6;
  if (!text || isStyleBoilerplateCaption(text) || isExactLabel(text) || captionSpecText(text) === "") return "";
  const short = shortenFact(text);
  if (!short || short.length < 2 || isExactLabel(short) || isStyleBoilerplateCaption(short) || startsWithShotName(short)) return "";
  // A style essay leftover that is only a number or unit is not a selling point.
  if (strippedEssay && /^\d/.test(short)) return "";
  return short;
}

function usableTitle(raw: string | null | undefined): string {
  const trimmed = raw?.trim() ?? "";
  // Dated draft titles (202…) are not product names.
  if (!trimmed || trimmed.startsWith("202")) return "";
  return usableFact(trimmed);
}

export function captionScript(parts: Array<string | null | undefined>): "zh" | "en" {
  const blob = parts.filter((part): part is string => typeof part === "string").join("\n");
  return /[\u3400-\u9fff]/.test(blob) ? "zh" : "en";
}

export function planSellingPointCaption(input: {
  specText?: string | null;
  productTitle?: string | null;
  /** Left-side product description. Not a style lock and not sent to the image model. */
  productNotes?: string | null;
  baseStyle?: string | null;
  shotPrompt?: string | null;
}): SellingCaptionPlan {
  const script = captionScript([
    input.specText,
    input.productTitle,
    input.productNotes,
    input.baseStyle,
    input.shotPrompt,
  ]);
  const spec = captionSpecText(input.specText ?? "");
  if (spec) return { text: spec, source: "spec", script };
  const written = [
    usableFact(input.productNotes),
    usableTitle(input.productTitle),
    usableFact(input.baseStyle),
    usableFact(input.shotPrompt),
  ].find((fact) => fact.length > 0);
  if (written) return { text: written, source: "info", script };
  return { text: "", source: "image", script };
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = 0;
  if (max === rn) h = ((gn - bn) / d) % 6;
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return { h, s, l };
}

function colorWord(h: number, s: number, l: number, script: "zh" | "en"): string {
  if (s < 0.15) {
    if (l > 0.72) return script === "zh" ? "浅色" : "Light";
    if (l < 0.28) return script === "zh" ? "深色" : "Dark";
    return script === "zh" ? "中性色" : "Neutral";
  }
  const zh = script === "zh";
  if (h < 15 || h >= 345) return zh ? "红色" : "Red";
  if (h < 45) return zh ? "橙色" : "Orange";
  if (h < 70) return zh ? "黄色" : "Yellow";
  if (h < 165) return zh ? "绿色" : "Green";
  if (h < 250) return zh ? "蓝色" : "Blue";
  if (h < 295) return zh ? "紫色" : "Purple";
  return zh ? "粉色" : "Pink";
}

/**
 * A short line from pixels that are not the empty plate.
 * No measurements, certifications, or efficacy words are added.
 */
export async function visibleSellingTrait(image: Buffer, script: "zh" | "en"): Promise<string> {
  const { data, info } = await sharp(image)
    .rotate()
    .flatten({ background: "#ffffff" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  let count = 0;
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  const channels = info.channels;
  for (let i = 0; i < data.length; i += channels) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    if (r >= 232 && g >= 232 && b >= 232) continue;
    count += 1;
    rSum += r;
    gSum += g;
    bSum += b;
  }
  let word = script === "zh" ? "浅色" : "Light";
  if (count >= 30) {
    const { h, s, l } = rgbToHsl(rSum / count, gSum / count, bSum / count);
    word = colorWord(h, s, l, script);
  }
  return script === "zh" ? `${word}外观` : `${word} look`;
}
