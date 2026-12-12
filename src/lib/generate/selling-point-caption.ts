import { DEPRECATED_STYLE_PROMPTS } from "@/lib/ai/deprecated-style-prompts";
import { STYLE_PROMPTS, type StylePrompt } from "@/lib/ai/style-prompts";
import { captionSpecText, isStyleBoilerplateCaption } from "@/lib/generate/info-shots";
import { matchSelectedStyle } from "@/lib/generate/scene-style";

/**
 * Caption for the 核心卖点 plate.
 * The user's spec text wins. Otherwise the line must be a short selling-point
 * introduction read from the product image (material, structure, or use).
 * A product name alone, a color phrase, a style name, or a shot name is not that line.
 */
export type SellingCaptionSource = "spec" | "image";

export interface SellingCaptionPlan {
  /** Empty until a vision pass reads the image. User spec text is already final. */
  text: string;
  source: SellingCaptionSource;
  script: "zh" | "en";
}

const CJK_LIMIT = 22;
const LATIN_LIMIT = 48;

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
    "浅色外观",
    "红色外观",
    "red look",
    "light look",
  ].map(normalizeLabel),
);

/** Claims the picture cannot prove. A selling line that contains one is dropped. */
const UNSEEN_CLAIM = /保湿|美白|祛斑|抗皱|抗菌|消炎|SPF|认证|专利|certified|\bFDA\b|\bISO\b|\bSGS\b|CE认证/i;

const COLOR_WORD = /浅色|深色|中性色|红色|橙色|黄色|绿色|蓝色|紫色|粉色|白色|黑色|灰色|棕色|米色|金色|银色|外观|\b(?:light|dark|neutral|red|orange|yellow|green|blue|purple|pink|white|black|gray|grey|brown|gold|silver|look)\b/gi;

function isExactLabel(value: string): boolean {
  return EXACT_LABELS.has(normalizeLabel(value));
}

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

function firstSentence(text: string): string {
  const stripped = text.trim().replace(/^["“”'「」]+|["“”'「」]+$/g, "");
  const first = stripped.split(/\r?\n|。|！|？|!|\?/)[0]?.trim() ?? "";
  const chars = Array.from(first);
  const limit = /[\u3400-\u9fff]/.test(first) ? CJK_LIMIT : LATIN_LIMIT;
  if (chars.length <= limit) return first;
  return chars.slice(0, limit).join("").trim();
}

/**
 * What remains after the product name and color words are removed.
 * A name alone, or a color phrase such as 浅色外观 / Red look, leaves nothing.
 */
function introductionRemainder(text: string, productTitle: string): string {
  let next = text;
  const title = productTitle.trim();
  if (title) next = next.split(title).join(" ");
  next = next.replace(COLOR_WORD, " ");
  return next.replace(/[\s，,。.!！？?\-—:：;；、]/g, "");
}

/**
 * A line that may be drawn under 核心卖点.
 * User spec text is accepted by the caller before this. This check is for
 * image-written copy: it must describe material, structure, or use, and it
 * must not be only the product name or a color phrase.
 */
export function qualifySellingIntroduction(
  raw: string | null | undefined,
  input?: { productTitle?: string | null },
): string {
  const original = raw?.trim() ?? "";
  if (!original || isStyleBoilerplateCaption(original) || matchSelectedStyle(original)) return "";
  const sentence = firstSentence(original);
  if (!sentence || sentence.length < 2) return "";
  if (isStyleBoilerplateCaption(sentence) || captionSpecText(sentence) === "") return "";
  if (isExactLabel(sentence) || startsWithShotName(sentence)) return "";
  if (matchSelectedStyle(sentence)) return "";
  if (/product in\s+.+\s+style/i.test(sentence)) return "";
  if (/\d/.test(sentence) || UNSEEN_CLAIM.test(sentence)) return "";
  const title = input?.productTitle?.trim() ?? "";
  if (introductionRemainder(sentence, title).length < 2) return "";
  return sentence;
}

export function captionScript(parts: Array<string | null | undefined>): "zh" | "en" {
  const blob = parts.filter((part): part is string => typeof part === "string").join("\n");
  return /[\u3400-\u9fff]/.test(blob) ? "zh" : "en";
}

export function planSellingPointCaption(input: {
  specText?: string | null;
  productTitle?: string | null;
  /** Left-side text. Used only to choose Chinese vs English, never as the caption. */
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
  return { text: "", source: "image", script };
}
