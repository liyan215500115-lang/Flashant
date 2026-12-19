import { isStyleBoilerplateCaption, captionSpecText } from "@/lib/generate/info-shots";
import { matchSelectedStyle } from "@/lib/generate/scene-style";
import { normalizePosterCopy, posterCopyLines, type PosterCopy } from "@/lib/poster/copy";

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
  /** Language of the four layers. Not inferred from the product name or the spec. */
  language: SellingPointLanguage;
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

const HAN = /\p{Script=Han}/u;
const KANA = /[\p{Script=Hiragana}\p{Script=Katakana}]/u;
const HANGUL = /\p{Script=Hangul}/u;
const ARABIC = /\p{Script=Arabic}/u;
const LATIN = /\p{Script=Latin}/u;

/**
 * Overlay copy matches 目标语种 only when its script belongs to that language.
 * A Latin target rejects Chinese. A Chinese target rejects Latin. Mixed lines fail.
 */
export function textMatchesSellingLanguage(text: string, language: SellingPointLanguage): boolean {
  const value = text.trim();
  if (!value) return true;
  const hasHan = HAN.test(value);
  const hasKana = KANA.test(value);
  const hasHangul = HANGUL.test(value);
  const hasArabic = ARABIC.test(value);
  const hasLatin = LATIN.test(value);
  if (language === "zh") return hasHan && !hasLatin && !hasKana && !hasHangul && !hasArabic;
  if (language === "ja") return (hasHan || hasKana) && !hasLatin && !hasHangul && !hasArabic;
  if (language === "ko") return hasHangul && !hasLatin && !hasHan && !hasKana && !hasArabic;
  if (language === "ar") return hasArabic && !hasLatin && !hasHan && !hasKana && !hasHangul;
  return hasLatin && !hasHan && !hasKana && !hasHangul && !hasArabic;
}

export function layersMatchSellingLanguage(layers: SellingPointLayers, language: SellingPointLanguage): boolean {
  const fields = [
    layers.title1,
    layers.title2,
    layers.dek,
    ...layers.points.flatMap((point) => [point.main, point.sub]),
  ];
  return fields.every((field) => textMatchesSellingLanguage(field, language));
}

export function posterCopyMatchesLanguage(copy: PosterCopy, language: SellingPointLanguage): boolean {
  const lines = posterCopyLines(copy);
  return lines.length > 0 && lines.every((line) => textMatchesSellingLanguage(line, language));
}

/**
 * Vision output is qualified only when every layer is present and each line
 * describes something other than a bare name, a bare color, a number, or a claim
 * the photo cannot show. When a language is given, every line must be that language.
 * User-typed poster copy does not pass through this.
 */
export function qualifySellingPointLayers(
  raw: unknown,
  productTitle = "",
  language?: SellingPointLanguage,
): SellingPointLayers | null {
  const parsed = parseSellingPointLayers(raw);
  if (!parsed) return null;
  const fields = [
    parsed.title1,
    parsed.title2,
    parsed.dek,
    ...parsed.points.flatMap((point) => [point.main, point.sub]),
  ];
  if (fields.some((field) => !fieldOk(field, productTitle))) return null;
  if (language && !layersMatchSellingLanguage(parsed, language)) return null;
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
    series: "",
    title1: clean(record.title1),
    title2: clean(record.title2),
    dek: clean(record.dek),
    points: mapped as SellingPointLayers["points"],
  };
  if (!layers.title1 || !layers.title2 || !layers.dek) return null;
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

/**
 * Four selling-point layers, drawn as in-scene poster lines.
 * Both title lines are kept. Each point keeps its main word and its smaller line.
 */
export function posterCopyFromSellingLayers(layers: SellingPointLayers): PosterCopy {
  return {
    series: "",
    title: `${layers.title1.trim()}\n${layers.title2.trim()}`,
    dek: layers.dek.trim(),
    tags: layers.points.map((point) => ({ en: point.main.trim(), cn: point.sub.trim() })),
  };
}

/** Poster fields the merchant already filled. Incomplete copy is not a layout. */
export function layersFromPosterFields(poster: unknown): SellingPointLayers | null {
  const record = poster && typeof poster === "object" ? poster as { copy?: unknown } : {};
  const copy = normalizePosterCopy(record.copy);
  const title = splitSellingTitle(copy.title);
  if (!title || !copy.dek || copy.tags.length < 3) return null;
  const points = copy.tags.slice(0, 3).map((tag) => ({ main: tag.en.trim(), sub: tag.cn.trim() }));
  if (points.some((point) => !point.main || !point.sub)) return null;
  return {
    series: "",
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

/** Languages the customer can choose, plus the interface languages. */
export const SELLING_POINT_LANGUAGES = [
  "en",
  "zh",
  "ja",
  "de",
  "fr",
  "es",
  "pt-BR",
  "ko",
  "it",
  "ar",
] as const;

export type SellingPointLanguage = (typeof SELLING_POINT_LANGUAGES)[number];

const LANGUAGE_ALIASES: Record<string, SellingPointLanguage> = {
  en: "en",
  "en-us": "en",
  "en-gb": "en",
  zh: "zh",
  "zh-cn": "zh",
  "zh-hans": "zh",
  "zh-tw": "zh",
  "zh-hant": "zh",
  ja: "ja",
  jp: "ja",
  de: "de",
  fr: "fr",
  es: "es",
  pt: "pt-BR",
  "pt-br": "pt-BR",
  ko: "ko",
  kr: "ko",
  it: "it",
  ar: "ar",
};

export const SELLING_POINT_LANGUAGE_NAME: Record<SellingPointLanguage, string> = {
  en: "English",
  zh: "Chinese",
  ja: "Japanese",
  de: "German",
  fr: "French",
  es: "Spanish",
  "pt-BR": "Brazilian Portuguese",
  ko: "Korean",
  it: "Italian",
  ar: "Arabic",
};

export function normalizeSellingPointLanguage(value: unknown): SellingPointLanguage | null {
  if (typeof value !== "string") return null;
  const key = value.trim().toLowerCase().replace(/_/g, "-");
  return LANGUAGE_ALIASES[key] ?? null;
}

/**
 * 目标语种 wins. With no platform language, use the interface language.
 * If both are missing, the copy is English.
 * Spec text and the product name do not choose the language.
 */
export function resolveSellingPointLanguage(input: {
  targetLanguage?: string | null;
  interfaceLanguage?: string | null;
}): SellingPointLanguage {
  return normalizeSellingPointLanguage(input.targetLanguage)
    ?? normalizeSellingPointLanguage(input.interfaceLanguage)
    ?? "en";
}

/** The vision prompt. The product name and the spec do not choose the language. */
export function sellingPointInstruction(input: {
  language: SellingPointLanguage;
  productTitle?: string;
  basis?: string;
}): string {
  const title = input.productTitle?.trim() ?? "";
  const basis = input.basis?.trim() ?? "";
  const language = SELLING_POINT_LANGUAGE_NAME[input.language];
  return [
    "You can see this product photo. Write selling-point copy about material, structure, or use that is visible.",
    `Write every line in ${language} only.`,
    "Do not write a series name. title1 and title2 are two separate title lines; do not drop the text after a comma. dek is one line under the title. points has three items, each with a bold main word and one smaller sub line.",
    basis ? `The merchant wrote this note. Use it as one basis, and do not output only that one line: ${basis}` : "There is no merchant note. Do not answer with only the product name.",
    title ? `Do not answer with only the product name "${title}".` : "Do not answer with only the product name.",
    "Do not answer with only a color. Do not invent parameters, certifications, efficacy, or any numbers.",
    "Output only JSON: {\"title1\":\"\",\"title2\":\"\",\"dek\":\"\",\"points\":[{\"main\":\"\",\"sub\":\"\"},{\"main\":\"\",\"sub\":\"\"},{\"main\":\"\",\"sub\":\"\"}]}",
  ].join("\n");
}

/**
 * What the pack does when vision cannot qualify four layers, including the one retry.
 * The unlettered plate is not stored as a success. The failure is not "the poster
 * switch is off". The shot debit is reversed by the same failure path as any other
 * shot that cannot be stored.
 */
export const SELLING_POINT_COPY_UNQUALIFIED = "selling_point_copy_unqualified";
