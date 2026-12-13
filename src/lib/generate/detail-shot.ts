import { allowSceneStyleLighting } from "@/lib/generate/scene-style";
import { classifyUsageMode, lifestyleShowsPerson, usageRequiresPerson } from "@/lib/generate/usage-mode";

/**
 * How a pack shot is sent to the model.
 * Every shot type keeps the original product photo as `productImageUrl`.
 * A previous generated image or a person is only `referenceImageUrl`.
 * A face / smear-on-skin prompt is only for beauty, and only when the
 * reference actually contains a person.
 */

export const BEAUTY_PERSON_CLOSEUP_PROMPT =
  "Extreme close-up of the person from the reference image using or wearing the product. Focus on the face/head/hands where the product is being applied or worn. The product itself should be visible in use (on skin, on head, on body) but do NOT show any product packaging, bottles, boxes, or containers. Keep the person visually IDENTICAL to the reference image — same face, same features, same skin tone. Soft diffused lighting, 100mm macro lens f/2.8, very shallow depth of field, editorial quality. CRITICAL: do NOT render any text or labels on the image.";

/** Same close-up role when the attached image is a style setting, not a face to copy. */
export const BEAUTY_CLOSEUP_ROLE =
  "Extreme close-up of this product in use. Focus on the face, head, or hands where the product is being applied or worn. The product itself should be visible in use (on skin, on head, on body) but do NOT show any product packaging, bottles, boxes, or containers. This shot stays a close-up of the product in use. Soft diffused lighting, 100mm macro lens f/2.8, very shallow depth of field, editorial quality. CRITICAL: do NOT render any text or labels on the image.";

export const PRODUCT_MACRO_LOCK =
  "Macro photograph of this exact product's material and structure. The product must stay clearly recognizable: same shape, color, hardware, and construction. Do not replace it with a face, skincare smear, cream on skin, or a different object.";

/** The attached image is a style reference, not a person to copy into the close-up. */
export const DETAIL_STYLE_REFERENCE_ONLY =
  "Style reference only: use the attached reference for background, tabletop, lighting, and color tone. This frame stays a material close-up of the product. Do not add a person.";

/** Per-shot fidelity. Color, material, and shape stay; usage state may change. */
export const FIDELITY_EN =
  "Fidelity: keep this product's real color, material, and overall shape language. You may show a different usage state required by the shot (worn, held, applied, or in use — not only packaging or a case). Close cases and lids fully; do not warp or melt the form; do not add logos, badges, tags, or marks absent from the source. No brand names invented. No marketing text drawn in frame. No pixel sizes, 8K, 4K, or hex color codes in the instruction sense as on-image content.";

export const FIDELITY_ZH =
  "保真：锁定本产品的真实颜色、材质与外形语言。允许按镜头职责展示用法中的形态（例如按用法戴上、拿着或在用，而不是只拍包装或收纳盒）。盒盖盖严；不变形、不熔化；不加原图没有的标志、小标或徽章。不杜撰品牌名。画面内不自绘营销字。不要写死尺寸/8K/4K/色号作为画面内容。";

/** Replaces style-lock-as-still-life. Locks product and person, not one frozen scene. */
export const PRODUCT_PERSON_FIDELITY =
  "Fidelity lock: keep this exact product's color, material, and overall shape language across shots. Camera angle and usage state may change when the shot role requires it (worn, held, applied, poured). Close lids and cases fully; do not warp, melt, or liquify the form; do not add logos, badges, stickers, or marks that are not in the source. When a person appears, keep the same person, face, features, and skin tone — do not cast a different model. Style lock is product + person identity, not copying one still life into every slot.";

export const PRODUCT_PERSON_FIDELITY_ZH =
  "保真锁：跨张锁定本产品的颜色、材质与外形语言。机位与用法态可按镜头职责变化（戴上、拿着、涂抹、倒出）。盒盖盖严；不变形、不熔化；不加原图没有的标志或小标。出现人物时锁定同一人、同一张脸与肤色。风格锁锁的是产品与人，不是把同一张静物复制到每个槽位。";

export const MULTI_ANGLE_SINGLE_FRAME =
  "Single frame only: one alternate clear camera angle of this same SKU on a seamless white or very light neutral ground. Do not collage multiple views, panels, or grids into one image. Do not add angle labels. Do not invent ports, badges, or marks absent from the source.";

export const MULTI_ANGLE_CAMERA =
  "Move the camera to a clearly different viewpoint (three-quarter or near-90° side). A tiny turn is not enough. Keep one product, one size, one frame.";

export const NO_SCENE_STYLE_ON_NON_SCENE =
  "Do not apply the left-side style's environment, wet reflective ground, neon rim light, golden-hour outdoors, or cosy interior plate to this shot. Use only the lighting defined for this shot role.";

/** Left-right compare frame. Fidelity constraints are appended after this sentence. */
export const COMPARE_SPLIT_LAYOUT =
  "Split-screen comparison layout: before/after or version A/B side by side on a clean pale or pure white background, clean vertical dividing line centered, equal product scale both sides. The two halves must show a difference a viewer can name in one sentence. If the copy names a real attribute or colorway, contrast that. If the source and the copy have no such difference, contrast viewpoint and finish of this same product: one half a more casual or higher-angle view, the other a clearly different angle (a true front versus a three-quarter or a near-90-degree side) and/or a more finished studio light. Do not use identical lighting, identical camera height, and the same angle on both sides. Do not deliver near-duplicates, a mirrored pair, or a slight crop of the same view";

/** Blocks a second colorway, a logo, or decorative light on a compare frame. */
export const COMPARE_ONLY_REAL_ATTRIBUTES =
  "Contrast only an attribute or function that is visible in the source image or stated in the copy. If the source has only one color, do not invent a second colorway. Do not paint a logo, brand name, or garbled lettering on the product. Do not add lighting effects, colored rims, under-glow, or indicator lights that are absent from the source. Do not change the product's appearance: do not change its shape, color, hardware, or lettering. Both sides stay this same product. If there is no real attribute to contrast, do not fabricate one and do not produce two nearly identical frames; the only allowed contrast is camera angle and lighting finish of this same unchanged product, and that contrast must be obvious.";

export const COMPARE_NAMED_DIFFERENCES =
  "Contrast only the colors or functions actually named in the copy. Do not invent an extra colorway, a logo, brand name, garbled lettering, or a lighting effect that is not in the source. Do not change the product's shape or hardware. Even when the copy names a color contrast, do not use the exact same angle on both sides.";

export const SELLING_POINTS_UNCHANGED_PRODUCT =
  "Photograph this exact product without changing its appearance. If the source image and the copy have no brand and no printed text, do not invent a logo, brand name, wordmark, or garbled lettering. If the product already has lettering, keep that lettering exactly as in the source — do not melt, redraw, misspell, or replace it. Do not add decorative lighting, colored rims, under-glow, or indicator lights that are not in the source. Do not paint callouts, leader lines, feature labels, slogans, captions, style names, or any marketing typography into the frame, around the product or on it. Leave the overlay space empty. Do not paint a bottom bar. Selling-point copy is overlaid later by the system in real type. Never render prompt instructions such as \"Product in clean style\" as visible text.";

export const SINGLE_COLOR_MERCHANDISING =
  "This SKU has only one color. Do not invent other colorways, metal tones, or a color board. Show this exact SKU only, in several merchandising displays: a clean white background, a material and texture close-up, and a flat lay. Lock the shape. Do not stretch, melt, or open the form into a C-shape or crescent.";

export const JEWELRY_SILHOUETTE_LOCK =
  "Jewelry must match the source silhouette exactly. Left and right must stay a matched pair. Do not melt, liquify, stretch, or open the form into a C-shape or crescent. Keep a closed bezel closed: a tight wavy bezel must not become an open, scalloped, or different frame.";

export const NO_INVENTED_ACCESSORIES =
  "Show only the product body and accessories that are actually visible in the source image or named in the copy. Do not invent scoops, sieve trays, charcoal packs, tools, cables, or inserts. Never render a non-electronic product with a charging cable, port, connector, or smart-hardware detail.";

export const NO_ELECTRONICS_ON_NONELECTRONIC =
  "This product is not electronic. Do not add a charging cable, port, connector, battery door, or smart-hardware detail that is not in the source.";

export const SOURCE_STRUCTURE_LOCK =
  "Do not add stickers, labels, tape, patches, or badges that are absent from the source photo. Keep structural proportions consistent with the source, including chimney or vent height, drawer size, and arch openings. Do not make a short part tall.";

export const NO_UNSEEN_STRUCTURE =
  "Do not depict structural parts that are not visible in the source photo, such as ports, connectors, cables, or a newly invented back mechanism, as if they were confirmed specifications.";

export const LIFESTYLE_DISTINCT_COMPOSITION =
  "A real usage setting, wider than in-use. Product in a practical place it belongs. Different camera height and placement from in_use and from atmosphere hero. Keep the same background, tabletop, lighting, and color tone as the rest of this pack.";

export const ATMOSPHERE_DISTINCT_COMPOSITION =
  "Spatial mood, not a usage documentary. Lone product hero, generous negative space, camera distinct from in_use and lifestyle. Keep the same background, tabletop, lighting, and color tone as the rest of this pack.";

export const PORTRAIT_REFERENCE_LOCK =
  "Use the portrait reference for any person in this image: the same person, the same face, the same features, and the same skin tone. Do not substitute a different model.";

/**
 * Vega's reference list can hold the product, the style photo, and the person
 * as separate input images. The style photo stays the second image. The person
 * is the third image, so a style upload does not replace the pack's face.
 */
export const SEPARATE_STYLE_AND_PORTRAIT =
  "Image roles: the first image is the product. The second image is the style reference only: background, tabletop, lighting, and color tone. Do not take the person from the second image. The third image is the portrait reference: keep that same person.";

/** Footwear frames often crop the face. Lock the visible body instead. */
export const FEET_PORTRAIT_LOCK =
  "Use the portrait reference for the visible person: the same feet, the same skin tone, and the same pants or cuffs. Do not switch to another person. A face may be out of frame; do not invent a different model.";

/** Missing or true locks the person. Only an explicit false opts out. */
export function personLockEnabled(lockPerson: boolean | null | undefined): boolean {
  return lockPerson !== false;
}

/** Generator marks, and watermarks already printed on the source photo, must not appear in the result. */
export const NO_SOURCE_WATERMARK =
  "Do not add a watermark, signature, or corner badge, and do not write AI生成 or 即梦AI. If the original product photo or the reference image contains a watermark or corner mark, do not reproduce it.";

const COLOR_GROUPS: Array<{ id: string; terms: string[] }> = [
  { id: "rose", terms: ["rose gold", "rose-gold", "玫瑰金"] },
  { id: "gold", terms: ["gold", "golden", "金色", "黄金"] },
  { id: "silver", terms: ["silver", "银色"] },
  { id: "black", terms: ["black", "黑色"] },
  { id: "white", terms: ["white", "白色"] },
  { id: "red", terms: ["red", "红色"] },
  { id: "blue", terms: ["blue", "蓝色"] },
  { id: "green", terms: ["green", "绿色"] },
  { id: "pink", terms: ["pink", "粉色", "粉红"] },
  { id: "yellow", terms: ["yellow", "黄色"] },
  { id: "brown", terms: ["brown", "棕色", "褐色"] },
  { id: "beige", terms: ["beige", "米色"] },
  { id: "purple", terms: ["purple", "紫色"] },
  { id: "orange", terms: ["orange", "橙色"] },
  { id: "gray", terms: ["gray", "grey", "灰色"] },
  { id: "copper", terms: ["copper", "铜色"] },
  { id: "platinum", terms: ["platinum", "铂金"] },
];

const JEWELRY_SIGNAL =
  /earring|earrings|jewelry|necklace|bracelet|bangle|brooch|pendant|anklet|耳饰|耳环|耳钉|耳坠|珠宝|首饰|项链|手链|手镯|戒指|吊坠/i;

const ELECTRONICS_SIGNAL =
  /earbud|earphone|headphone|bluetooth|usb|charger|charging|电子|耳机|充电|蓝牙|数码/i;

const OMIT_CATEGORY_HINT = new Set([
  "detail",
  "scene_atmosphere",
  "multi_angle",
  "color_variants",
  "selling_points",
  "compare",
  "material",
  "size",
  "craft",
]);

export function packStyleLocked(input: {
  baseStyle?: string | null;
  referenceImageUrl?: string | null;
}): boolean {
  return Boolean(input.baseStyle?.trim() || input.referenceImageUrl?.trim());
}

export function listedProductColors(copy: string): string[] {
  let text = copy.toLowerCase();
  text = text.replace(/white background|纯白背景|白色背景|白底/g, " ");
  const found: string[] = [];
  for (const group of COLOR_GROUPS) {
    if (!group.terms.some((term) => text.includes(term))) continue;
    found.push(group.id);
    for (const term of group.terms) text = text.split(term).join(" ");
  }
  return found;
}

/** Two or more distinct product colors in the copy. A generic word like "colors" does not count. */
export function copyListsMultipleColors(copy: string): boolean {
  return listedProductColors(copy).length >= 2;
}

export function mentionsJewelry(copy: string): boolean {
  return JEWELRY_SIGNAL.test(copy);
}

export function copyDescribesElectronics(category: string | null | undefined, copy: string): boolean {
  if (category === "electronics") return true;
  return ELECTRONICS_SIGNAL.test(copy);
}

export function applyPackPromptGuards(
  prompt: string,
  input: { detailKey: string; styleLocked: boolean; followSelectedStyle?: boolean },
): string {
  const parts = [prompt.trim()];
  if (input.styleLocked && !prompt.includes(PRODUCT_PERSON_FIDELITY)) parts.push(PRODUCT_PERSON_FIDELITY);
  if (input.detailKey === "multi_angle" && !prompt.includes("Single frame only")) {
    parts.push(MULTI_ANGLE_SINGLE_FRAME);
  }
  if (
    !input.followSelectedStyle
    && !allowSceneStyleLighting(input.detailKey)
    && !prompt.includes(NO_SCENE_STYLE_ON_NON_SCENE)
  ) {
    parts.push(NO_SCENE_STYLE_ON_NON_SCENE);
  }
  if (!prompt.includes(NO_SOURCE_WATERMARK)) parts.push(NO_SOURCE_WATERMARK);
  return parts.filter(Boolean).join(" ");
}

export function packShotTemplatePatch(detailKey: string, copy: string): {
  composition?: string;
  lighting?: string;
  camera?: string;
  mood?: string;
} {
  if (detailKey === "color_variants" && !copyListsMultipleColors(copy)) {
    return {
      composition: SINGLE_COLOR_MERCHANDISING,
      lighting: "Soft even studio light and the same exposure in every display, so the one real color stays accurate.",
      camera: "Merchandising frames of this one SKU only: straight-on on white, a material close-up, and a flat lay. Do not build a color grid.",
      mood: "Same product, locked shape, no invented colorways.",
    };
  }
  if (detailKey === "compare") {
    const fidelity = copyListsMultipleColors(copy) ? COMPARE_NAMED_DIFFERENCES : COMPARE_ONLY_REAL_ATTRIBUTES;
    return {
      composition: `${COMPARE_SPLIT_LAYOUT}. ${fidelity}`,
    };
  }
  return {};
}

export function extraPackInstructions(input: {
  detailKey: string;
  category?: string | null;
  copy?: string | null;
  lockPortrait?: boolean;
}): string[] {
  const copy = input.copy ?? "";
  const lines = [SOURCE_STRUCTURE_LOCK];
  if (input.detailKey === "multi_angle") lines.push(NO_UNSEEN_STRUCTURE);
  if (mentionsJewelry(copy)) lines.push(JEWELRY_SILHOUETTE_LOCK);
  if (input.detailKey === "brand_story" || input.detailKey === "gift_accessory") {
    lines.push(NO_INVENTED_ACCESSORIES);
  } else if (!copyDescribesElectronics(input.category, copy)) {
    lines.push(NO_ELECTRONICS_ON_NONELECTRONIC);
  }
  if (input.lockPortrait) {
    const mode = classifyUsageMode({ category: input.category, texts: [copy] });
    lines.push(mode === "wear_on_feet" ? FEET_PORTRAIT_LOCK : PORTRAIT_REFERENCE_LOCK);
  }
  return lines;
}

const PERSON_SIGNAL =
  /person|people|model|face|facial|\bhands?\b|skin|wearing|worn|applying|smear|模特|人物|人脸|面部|手部|皮肤|佩戴|穿着|涂抹|上脸/i;

/** Product plates stay product-only even when the pack has a model. */
const PRODUCT_STILL_KEYS = new Set([
  "detail",
  "multi_angle",
  "flatlay",
  "selling_points",
  "compare",
  "material",
  "size",
  "craft",
]);

export function referenceContainsPerson(
  parts: Array<string | null | undefined>,
  explicit?: boolean,
): boolean {
  if (explicit === true) return true;
  if (explicit === false) return false;
  return parts.some((part) => typeof part === "string" && PERSON_SIGNAL.test(part));
}

/**
 * Shots that can show a person and therefore receive the pack portrait when
 * person lock is on. Product still lifes stay off this list so a face
 * reference cannot pull them into a different scene. Atmosphere includes a
 * person only when the context already asks for one.
 */
export function shotIncludesPerson(input: {
  detailKey: string;
  category?: string | null;
  contextText?: string | null;
}): boolean {
  if (PRODUCT_STILL_KEYS.has(input.detailKey)) return false;
  if (input.detailKey === "in_use") {
    const mode = classifyUsageMode({
      category: input.category,
      texts: [input.contextText],
    });
    return usageRequiresPerson(mode, input.contextText ?? "");
  }
  if (input.category === "fashion" && (input.detailKey === "lifestyle" || input.detailKey === "color_variants")) {
    return true;
  }
  if (input.detailKey === "lifestyle") {
    const mode = classifyUsageMode({
      category: input.category,
      texts: [input.contextText],
    });
    if (lifestyleShowsPerson(mode)) return true;
    return referenceContainsPerson([input.contextText]);
  }
  if (input.detailKey === "scene_atmosphere" || input.detailKey === "color_variants") {
    return referenceContainsPerson([input.contextText]);
  }
  return false;
}

/** A shot that can establish the pack's face. color_variants consumes that face; it does not create it. */
export function isPortraitAnchor(detailKey: string): boolean {
  return detailKey === "in_use" || detailKey === "lifestyle" || detailKey === "scene_atmosphere";
}

export function omitPackCategoryHint(detailKey: string): boolean {
  return OMIT_CATEGORY_HINT.has(detailKey);
}

export type PackShotMode = "product_macro" | "beauty_person_closeup" | "scene_reference" | "standard";

export interface PackShotPlan {
  mode: PackShotMode;
  /** Img2img subject. Always the original product photo, for every shot type. */
  productImageUrl: string;
  referenceImageUrl?: string;
  /** Replaces the assembled detail prompt. Only the beauty person close-up. */
  promptOverride?: string;
  /** Category scene hints fight a product macro, so they are omitted. */
  omitCategoryHint: boolean;
}

const SCENE_TYPES = new Set(["lifestyle", "scene_atmosphere", "in_use"]);

export function planPackShot(input: {
  detailKey: string;
  category?: string | null;
  productImageUrl: string;
  referenceImageUrl?: string | null;
  /** Face from style lock or from an earlier people shot in this pack. */
  portraitImageUrl?: string | null;
  referenceHasPerson?: boolean;
  contextText?: string | null;
}): PackShotPlan {
  const productImageUrl = input.productImageUrl;
  const incoming = input.referenceImageUrl?.trim() || undefined;
  const portrait = input.portraitImageUrl?.trim() || undefined;
  const people = shotIncludesPerson({
    detailKey: input.detailKey,
    category: input.category,
    contextText: input.contextText,
  });
  const usageMode = classifyUsageMode({
    category: input.category,
    texts: [input.contextText],
  });
  const wearOnEars = (input.detailKey === "in_use" || input.detailKey === "lifestyle")
    && usageMode === "wear_on_ears";
  // A case still is not a face lock. Sending it again makes earbuds shots copy the case.
  const reference = people && portrait
    ? portrait
    : wearOnEars
      ? undefined
      : incoming;
  const person = Boolean(reference) && referenceContainsPerson(
    [input.contextText],
    input.referenceHasPerson,
  );

  if (input.detailKey === "detail") {
    if (input.category === "beauty" && person) {
      return {
        mode: "beauty_person_closeup",
        productImageUrl,
        referenceImageUrl: reference,
        promptOverride: BEAUTY_PERSON_CLOSEUP_PROMPT,
        omitCategoryHint: false,
      };
    }
    return {
      mode: "product_macro",
      productImageUrl,
      // The pack reference is the style image. The portrait anchor stays off this shot.
      referenceImageUrl: incoming,
      omitCategoryHint: true,
    };
  }

  if (SCENE_TYPES.has(input.detailKey) && reference) {
    return {
      mode: "scene_reference",
      productImageUrl,
      referenceImageUrl: reference,
      omitCategoryHint: omitPackCategoryHint(input.detailKey),
    };
  }

  return {
    mode: "standard",
    productImageUrl,
    referenceImageUrl: reference,
    omitCategoryHint: omitPackCategoryHint(input.detailKey),
  };
}
