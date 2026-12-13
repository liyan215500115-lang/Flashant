import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { getProvider } from "@/lib/ai/registry";
import { configuredVegaImageModel, configuredVegaLiteImageModel } from "@/lib/ai/tencent-vega";
import { releaseGeneratingProject } from "@/lib/project-status";

// Hobby Fluid Compute default and maximum are both 300 seconds.
// Pro can be configured up to 800. This project is on Hobby, so do not exceed 300.
// Vega hero polling stops at the pack budget (270s) so close-out still fits.
export const maxDuration = 300;
import { generationPlatformSpec } from "@/lib/platform-specs";
import { getSignedGetUrl } from "@/lib/s3";
import { fetchImageBuffer } from "@/lib/overlay-logo";
import { brandStylePromptSuffix } from "@/lib/logo-overlay";
import { uploadBuffer, hasS3Config } from "@/lib/s3";
import { captionSpecText, isInfoShot } from "@/lib/generate/info-shots";
import { BLANKET_TEXT_BAN, PRESERVE_PRODUCT_LETTERING, shotPreservesProductLettering } from "@/lib/generate/product-lettering";
import { compositeSpecCaption } from "@/lib/spec-caption";
import { composePoster } from "@/lib/poster/compose";
import {
  layersFromPosterFields,
  sellingPointBasis,
  resolveSellingPointLanguage,
  SELLING_POINT_COPY_UNQUALIFIED,
  type SellingPointLayers,
  type SellingPointWriteRequest,
} from "@/lib/generate/selling-point-copy";
import { CAPTION_GLYPHS_MISSING } from "@/lib/generate/selling-point-font";
import { renderSellingPointPlate } from "@/lib/generate/selling-point-plate";
import { writeSellingPointLayersFromImage } from "@/lib/generate/selling-point-vision";
import { parsePosterJob, posterCopyLines, posterFailureCode } from "@/lib/poster/copy";
import { prepareReferenceImage } from "@/lib/reference-image";
import { ASYNC_ENGINES, BRIA_SCENE_TYPES, BEAUTY_DARK_SURFACE_GUARD } from "@/lib/ai/constants";
import { chargeScreenedGeneration, localPlanTier, refundGenerationDebit, type DebitHold } from "@/lib/creem/credits-runtime";
import { spendErrorResponse, withRefundFlag } from "@/lib/creem/http";
import {
  creemModerationMode,
  moderationHttpResponse,
  promptsForModeration,
  SCREEN_PLACEHOLDERS,
  screenGenerationPrompts,
} from "@/lib/creem/moderation";
import { sharedStaticPromptFragments } from "@/lib/creem/static-fragments";
import {
  applyPackPromptGuards,
  ATMOSPHERE_DISTINCT_COMPOSITION,
  BEAUTY_CLOSEUP_ROLE,
  BEAUTY_PERSON_CLOSEUP_PROMPT,
  COMPARE_NAMED_DIFFERENCES,
  COMPARE_ONLY_REAL_ATTRIBUTES,
  COMPARE_SPLIT_LAYOUT,
  extraPackInstructions,
  isPortraitAnchor,
  JEWELRY_SILHOUETTE_LOCK,
  FIDELITY_EN,
  LIFESTYLE_DISTINCT_COMPOSITION,
  MULTI_ANGLE_CAMERA,
  MULTI_ANGLE_SINGLE_FRAME,
  NO_ELECTRONICS_ON_NONELECTRONIC,
  NO_SCENE_STYLE_ON_NON_SCENE,
  NO_INVENTED_ACCESSORIES,
  NO_SOURCE_WATERMARK,
  NO_UNSEEN_STRUCTURE,
  DETAIL_STYLE_REFERENCE_ONLY,
  packShotTemplatePatch,
  FEET_PORTRAIT_LOCK,
  SEPARATE_STYLE_AND_PORTRAIT,
  packStyleLocked,
  personLockEnabled,
  planPackShot,
  PORTRAIT_REFERENCE_LOCK,
  PRODUCT_MACRO_LOCK,
  SELLING_POINTS_UNCHANGED_PRODUCT,
  PRODUCT_PERSON_FIDELITY,
  shotIncludesPerson,
  SINGLE_COLOR_MERCHANDISING,
  SOURCE_STRUCTURE_LOCK,
  type PackShotPlan,
} from "@/lib/generate/detail-shot";
import {
  allowSceneStyleLighting,
  resolveSelectedStyle,
  packShotFollowsSelectedStyle,
  packShotRole,
  sceneStyleHint,
  sceneStyleStaticFragments,
  SELLING_POINTS_LAYOUT,
  STYLE_REFERENCE_SETTING,
  stripStyleEssays,
} from "@/lib/generate/scene-style";
import { styledPackComposition, styledPackTechnical } from "@/lib/generate/pack-style";
import { frameContainsPerson } from "@/lib/generate/portrait-frame";
import {
  classifyUsageMode,
  lifestyleUsageInsert,
  stripInUseWearOnEarsBlockers,
  usageInsert,
  usageInsertFragments,
  wearOnEarsClosingConstraint,
} from "@/lib/generate/usage-mode";
import { CATEGORY_RECOMMENDED_SHOTS } from "@/lib/generate/pack-recommendations";
import {
  heroMissReason,
  heroStoredOutput,
  heroWaitDeadline,
  pollHeroPrediction,
  usesLongHeroWait,
} from "@/lib/generate/hero-wait";
import {
  MIN_START_MS,
  NOT_STARTED_REASON,
  PACK_BUDGET_MS,
} from "@/lib/generate/pack-timing";
import { claimProjectPack, normalizePackIdempotencyKey, type PackLockStore } from "@/lib/generate/pack-run";
import { creditsForImages, creditsPerSuccessfulImage } from "@/lib/generate/generation-cost";
import { resolveOutputSize } from "@/lib/generate/output-size";
import { SINGLE_IMAGE_RUN_MAX, singleImageRunExceedsCap } from "@/lib/generate/single-image-quantity";
import { packEngineType, vegaVariantUnavailableMessage } from "@/lib/generate/pack-engine";
import { preparePackReferenceImage, resolveReferenceSource } from "@/lib/generate/pack-reference";
import { packFailureReasonLabel } from "@/lib/generate/pack-summary";
import { isVegaImageEntry, redactImageLocator, sameVegaAsset } from "@/lib/generate/vega-image-input";
import type { PlanTier, Prisma } from "@prisma/client";

function debitSnapshot(value: DebitHold | null): { accountId: string; transactionId: string } | null {
  if (!value) return null;
  return { accountId: value.accountId, transactionId: value.transactionId };
}

// ── Module-level constants ──

// Structured prompt templates — 5-element formula inspired by awesome-gpt-image-2:
// [Subject from user] + [Composition] + [Lighting] + [Camera] + [Technical]
// Subject is user-provided (from enhancer or basePrompt). The rest is per-type defaults.
const TYPE_TEMPLATES: Record<string, {
  composition: string;
  lighting: string;
  camera: string;
  mood: string;
  technical: string;
}> = {
  // ── Scene types (model + real environment) ──
  lifestyle: {
    composition: LIFESTYLE_DISTINCT_COMPOSITION,
    lighting: "Soft daylight",
    camera: "≈50mm, moderate depth; environmental context readable",
    mood: "Lived-in, attainable, warm and believable",
    technical: "Photoreal. No magazine brand names. No on-image text.",
  },
  scene_atmosphere: {
    composition: ATMOSPHERE_DISTINCT_COMPOSITION,
    lighting: "",
    camera: "≈85mm feel, shallow depth, product pin-sharp",
    mood: "Cinematic mood without naming luxury houses",
    technical: "Photoreal. No on-image text. No 8K tokens.",
  },
  in_use: {
    composition: "IN USE only: medium-close candid of the product being used, with required person-product contact. Distinct framing from the wider lifestyle shot and from the atmosphere hero. Keep the same background, tabletop, lighting, and color tone as the rest of this pack.",
    lighting: "Soft daylight",
    camera: "50mm feel, shallow depth, product and contact sharp, face secondary if needed",
    mood: "Candid everyday realness, not fashion-drama",
    technical: "Photoreal editorial lifestyle photography. No 8K/4K tokens. No on-image text.",
  },
  // ── Product detail types ──
  detail: {
    composition: "Extreme close-up of material and structure; product surface dominates; no packaging hero; no scene environment",
    lighting: "Soft diffused macro light with a gentle raking accent to reveal texture — not neon, not window-lifestyle plates",
    camera: "≈100mm macro feel, shallow depth, micro-texture sharp",
    mood: "Tactile craftsmanship reveal",
    technical: "Photoreal macro. No on-image text. No 8K tokens. No #FFFFFF requirement.",
  },
  multi_angle: {
    composition: MULTI_ANGLE_SINGLE_FRAME,
    lighting: "Consistent soft studio light on white or light ground — not scene neon, not lifestyle windows",
    camera: MULTI_ANGLE_CAMERA,
    mood: "Clean catalog clarity",
    technical: "Photoreal packshot. No collage. No on-image text. No 8K tokens. No #FFFFFF literal.",
  },
  flatlay: {
    composition: "Overhead flat lay from directly above, product centered, only complementary items that fit. Even soft light. No left-style wet-neon rooms.",
    lighting: "Soft even diffused lighting, no harsh shadows, clean neutral illumination",
    camera: "Overhead, full frame sharpness, perfectly perpendicular",
    mood: "Clean catalog arrangement",
    technical: "Photoreal flat lay. No on-image text. No 8K tokens.",
  },
  color_variants: {
    composition: "Product color variants in a clean display, consistent angle and scale. No scene-style lighting.",
    lighting: "Consistent soft studio lighting, identical exposure for accurate color comparison",
    camera: "Fixed camera position across displays",
    mood: "Professional catalog presentation, clean and informative",
    technical: "Photoreal catalog. No on-image text. No 8K tokens.",
  },
  // ── Info/spec types (white bg + text overlay via Canvas) ──
  selling_points: {
    composition: `Product centered in the upper-middle of a pure white infinity background. ${SELLING_POINTS_LAYOUT} ${SELLING_POINTS_UNCHANGED_PRODUCT} The empty space must stay blank, with no pagination dots, UI chrome, or half-empty collage panels.`,
    lighting: "Three-point studio lighting: large softbox key from top-left, subtle fill from front, soft separation from the background, 5500K. No colored glow, under-glow, or decorative rim light that is not in the source photo",
    camera: "f/8 for full product sharpness, 70mm lens, straight-on product photography angle",
    mood: "Clean minimal e-commerce packshot, pure professional presentation",
    technical: "Photoreal e-commerce product photography. No on-image text.",
  },
  material: {
    composition: "Extreme macro close-up of product material and texture, filling most of the frame, clean light ground, empty margin for text overlay",
    lighting: "Soft diffused macro light, subtle directional accent to reveal surface texture",
    camera: "Macro feel, very shallow depth of field, crisp micro-texture detail",
    mood: "Premium material showcase, tactile and informative",
    technical: "Photoreal macro. No on-image text. No 8K tokens.",
  },
  size: {
    composition: "Product on a light ground with a common real-world scale reference, both equally sharp, generous empty space for text overlay. Do not draw rulers or text.",
    lighting: "Clean even studio light, no shadows on the ground",
    camera: "Straight-on angle, both product and reference sharp",
    mood: "Professional size reference photography, clean and informative",
    technical: "Photoreal. No on-image text.",
  },
  craft: {
    composition: "Still life on a clean surface revealing workmanship, empty margin for text overlay. No scene neon.",
    lighting: "Soft directional key light raking to reveal surface texture and craftsmanship",
    camera: "Shallow depth of field highlighting craftsmanship details",
    mood: "Artisanal quality reveal, craftsmanship and attention to detail",
    technical: "Photoreal. No on-image text.",
  },
  compare: {
    composition: `${COMPARE_SPLIT_LAYOUT}. ${COMPARE_ONLY_REAL_ATTRIBUTES}`,
    lighting: "Same white balance both sides, equal product scale. Lighting finish may differ when that is the contrast (casual mixed daylight vs finished 5500K studio). Do not use the exact same key height and the same angle on both halves.",
    camera: "Equal focal length and equal product size both sides, f/8–f/11. The camera position must change: a front or higher-angle view versus a three-quarter or near-90-degree side. A small turn is not an angle change.",
    mood: "Professional comparison presentation, clean and informative, empty space for text overlay",
    technical: "Photoreal comparison. No on-image text. No scene-style lighting.",
  },
  // ── Brand/experience types. Not scene shots: do not inject the left style. ──
  brand_story: {
    composition: "Premium unboxing of this exact product body only. Packaging may appear only if it is in the source image. Do not surround the product with invented accessories.",
    lighting: "Warm window light, soft natural illumination, gentle wrap-around shadows",
    camera: "Slight overhead angle, editorial quality",
    mood: "Premium unboxing of this product body",
    technical: "Photoreal. No on-image text.",
  },
  gift_accessory: {
    composition: "Main product on a clean light surface with only accessories that are visible in the source image or named in the copy. Do not invent extras, cables, or ports.",
    lighting: "Soft even studio light, all items equally illuminated",
    camera: "Edge-to-edge sharpness across the real items",
    mood: "Clean visual inventory, professional and comprehensive",
    technical: "Photoreal. No on-image text. No scene neon.",
  },
};

// Category → default style + recommended detail types + composition hint.
// When user selects a category, the frontend auto-selects recommended types
// and sets the matching style for visual consistency.
const CATEGORY_PROFILES: Record<string, {
  name: string;
  defaultStyle: string;     // STYLE_GUIDANCE key
  recommendedTypes: string[]; // detail type keys to pre-select
  compositionHint: string;  // extra composition direction for enhancer
}> = {
  beauty: {
    name: "美妆护肤",
    defaultStyle: "dark_moody",
    recommendedTypes: [...CATEGORY_RECOMMENDED_SHOTS.beauty],
    compositionHint: "High-end beauty product, glossy reflections, premium packaging, dark matte charcoal or near-black wood surface, cool cyan-blue rim light, luxury cosmetic aesthetic",
  },
  fashion: {
    name: "服饰配饰",
    defaultStyle: "in_use",
    recommendedTypes: [...CATEGORY_RECOMMENDED_SHOTS.fashion],
    compositionHint: "Keep the real silhouette, material, and color of the garment or accessory. Soft natural light, editorial finish.",
  },
  electronics: {
    name: "3C数码",
    defaultStyle: "dark_moody",
    // H.1: keep in_use off the default list so recommended counts and credits stay put.
    // A manually checked in_use shot still follows the electronics usage rules.
    recommendedTypes: [...CATEGORY_RECOMMENDED_SHOTS.electronics],
    compositionHint: "Sleek tech product. Do not add neon rim lights, under-glow, ports, or colored lighting that is not in the source photo.",
  },
  food: {
    name: "食品饮料",
    defaultStyle: "natural",
    recommendedTypes: [...CATEGORY_RECOMMENDED_SHOTS.food],
    compositionHint: "Fresh natural ingredients, golden hour warm light, organic textures, rustic wood or ceramic surfaces, wellness-lifestyle mood",
  },
  home: {
    name: "家居生活",
    defaultStyle: "cosy",
    recommendedTypes: [...CATEGORY_RECOMMENDED_SHOTS.home],
    compositionHint: "Warm hygge interior, soft window light through linen, Scandinavian-Japandi aesthetic, natural textures, serene and grounded atmosphere",
  },
  general: {
    name: "通用",
    defaultStyle: "white",
    recommendedTypes: [...CATEGORY_RECOMMENDED_SHOTS.general],
    compositionHint: "Clean professional e-commerce presentation, pure white background, three-point studio lighting, crisp product focus",
  },
};

/**
 * Every shot in one pack uses the selected merchant engine.
 * Vega Lite runs only when that option is selected. Anything else stays on Vega 1.5 Pro.
 * The pack fails before the first shot when that variant is not registered.
 */
function getEngineForDetailType(engine: "vega" | "vega-lite"): { provider: ReturnType<typeof getProvider>; engine: "vega" | "vega-lite" } {
  return { provider: getProvider(engine), engine };
}

// Model version mapping for engines routed through Replicate.
// bria is intentionally absent: its provider hardcodes the version internally.
const ENGINE_MODELS: Record<string, string> = {
  flux: "black-forest-labs/flux-2-pro",
  sdxl: "stability-ai/sdxl",
  playground: "playgroundai/playground-v2.5-1024px-aesthetic",
};

/** Model id stored on the image. Vega's value is the model that was called, never a secret. */
function modelVersionForEngine(engine: string, provider: { model?: string } | undefined): string | undefined {
  if (engine === "vega" || engine === "vega-lite") {
    const fromProvider = typeof provider?.model === "string" ? provider.model.trim() : "";
    if (fromProvider) return fromProvider;
    return engine === "vega-lite" ? configuredVegaLiteImageModel() : configuredVegaImageModel();
  }
  if (engine === "openai") return "gpt-image-2";
  return ENGINE_MODELS[engine];
}

const PERSIST_ATTEMPTS = 3;
const PERSIST_RETRY_MS = 150;

/**
 * Copy a provider image onto our storage as soon as the bytes are in hand.
 * Retries a timed-out fetch (a US function pulling Shanghai COS) and only then
 * keeps the provider URL. The URL is not logged: signed provider URLs can carry secrets.
 * A failed transfer is not reported as our file.
 */
async function reuploadGeneratedImage(input: {
  sourceUrl: string;
  buffer?: Buffer;
  mimeType: string;
  generatedImageId: string;
}): Promise<string> {
  if (!hasS3Config()) return input.sourceUrl;
  let lastMessage = "persist_failed";
  for (let attempt = 1; attempt <= PERSIST_ATTEMPTS; attempt += 1) {
    try {
      const imageBuf = input.buffer ?? await fetchImageBuffer(input.sourceUrl, 12_000);
      const uploaded = await uploadBuffer(imageBuf, input.mimeType || "image/png", "generated/");
      await db.generatedImage.update({
        where: { id: input.generatedImageId },
        data: { url: uploaded.publicUrl, s3Key: uploaded.s3Key },
      });
      return uploaded.publicUrl;
    } catch (error) {
      lastMessage = error instanceof Error ? error.message : "persist_failed";
      console.error(`Failed to persist generated image (attempt ${attempt}/${PERSIST_ATTEMPTS}): ${lastMessage}`);
      if (attempt < PERSIST_ATTEMPTS) {
        await new Promise((resolve) => setTimeout(resolve, PERSIST_RETRY_MS * attempt));
      }
    }
  }
  console.error("Generated image persistence failed after retries; keeping the provider URL");
  return input.sourceUrl;
}

/**
 * Re-upload a generated image so the provider URL cannot expire.
 * The stored file stays clean. Logo overlay is a later export step and must
 * not be written back onto generatedImage.url.
 * `sourceBuffer` is the image to store, including a spec caption already drawn on it.
 */
async function postProcessImage(
  imageUrl: string,
  mimeType: string,
  generatedImageId: string,
  sourceBuffer?: Buffer,
): Promise<string> {
  return reuploadGeneratedImage({
    sourceUrl: imageUrl,
    buffer: sourceBuffer,
    mimeType,
    generatedImageId,
  });
}

/**
 * Poll a prediction until it completes or times out.
 * Used by both the sync-generation and batch paths.
 */
async function pollPrediction(
  provider: ReturnType<typeof getProvider>,
  predictionId: string,
  pollMs: number = 1000,
  maxPolls: number = 30,
) {
  let result = await provider.getPrediction(predictionId);
  let polls = 0;
  while (result.status === "processing" && polls < maxPolls) {
    await new Promise((r) => setTimeout(r, pollMs));
    result = await provider.getPrediction(predictionId);
    polls++;
  }
  return result;
}

/** Static copy the model sees. Creem screens user text, or a placeholder when none remains. */
function generationStaticFragments(): string[] {
  const fragments = sharedStaticPromptFragments();
  for (const template of Object.values(TYPE_TEMPLATES)) {
    fragments.push(template.composition, template.lighting, template.camera, template.mood, template.technical);
  }
  for (const profile of Object.values(CATEGORY_PROFILES)) {
    fragments.push(profile.compositionHint);
  }
  fragments.push(
    BEAUTY_DARK_SURFACE_GUARD,
    "CRITICAL: Keep the product and any person visually IDENTICAL to the reference image — same shape, same color, same materials, same details. Only change the background, scene, pose, framing, or camera angle. Do NOT substitute the product with a different one.",
    "CRITICAL: do NOT render any text, words, letters, labels, numbers, or writing on the image.",
    PRESERVE_PRODUCT_LETTERING,
    "Keep any person visually identical to the reference image — same face, same body, same clothing.",
    BEAUTY_PERSON_CLOSEUP_PROMPT,
    BEAUTY_CLOSEUP_ROLE,
    PRODUCT_MACRO_LOCK,
    DETAIL_STYLE_REFERENCE_ONLY,
    FIDELITY_EN,
    PRODUCT_PERSON_FIDELITY,
    MULTI_ANGLE_SINGLE_FRAME,
    MULTI_ANGLE_CAMERA,
    NO_SCENE_STYLE_ON_NON_SCENE,
    ...usageInsertFragments(),
    NO_SOURCE_WATERMARK,
    COMPARE_SPLIT_LAYOUT,
    COMPARE_ONLY_REAL_ATTRIBUTES,
    COMPARE_NAMED_DIFFERENCES,
    SELLING_POINTS_UNCHANGED_PRODUCT,
    SINGLE_COLOR_MERCHANDISING,
    JEWELRY_SILHOUETTE_LOCK,
    NO_INVENTED_ACCESSORIES,
    NO_ELECTRONICS_ON_NONELECTRONIC,
    SOURCE_STRUCTURE_LOCK,
    NO_UNSEEN_STRUCTURE,
    LIFESTYLE_DISTINCT_COMPOSITION,
    ATMOSPHERE_DISTINCT_COMPOSITION,
    PORTRAIT_REFERENCE_LOCK,
    FEET_PORTRAIT_LOCK,
    ...sceneStyleStaticFragments(),
  );
  return fragments;
}

type DetailShotInput = { key?: unknown; prompt?: unknown; specText?: unknown };

function detailShotList(value: unknown): Array<{ key: string; prompt: string; specText: string }> {
  if (!Array.isArray(value)) return [];
  const shots: Array<{ key: string; prompt: string; specText: string }> = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const record = item as DetailShotInput;
    if (typeof record.key !== "string" || !record.key.trim()) continue;
    shots.push({
      key: record.key.trim(),
      prompt: typeof record.prompt === "string" ? record.prompt : "",
      specText: captionSpecText(typeof record.specText === "string" ? record.specText : ""),
    });
  }
  return shots;
}

function withoutSpecText(prompt: string, specText: string): string {
  const spec = specText.trim();
  if (!spec || !prompt.includes(spec)) return prompt;
  return prompt.split(spec).join(" ").replace(/\s+/g, " ").trim();
}

function assemblePackPrompt(
  dt: { key: string; prompt: string; specText?: string },
  plan: PackShotPlan,
  input: {
    baseStyle?: string;
    referenceImageUrl?: string;
    category?: string;
    lockPortrait?: boolean;
    /** Left-side style key. Independent of style lock, which is `baseStyle`. */
    sceneStyle?: string;
    /** Product title. Used for usage classification, not pasted as a scene. */
    projectTitle?: string;
    /** True when a style reference image will actually be sent with this pack. */
    styleReferenceAttached?: boolean;
    /** This shot's second image is the uploaded style photo, not a person lock. */
    referenceIsStyleSetting?: boolean;
    /** The person is a third image. The second image stays the style photo. */
    portraitAttached?: boolean;
  },
): string {
  const styleLocked = packStyleLocked(input);
  const selectedStyleEarly = resolveSelectedStyle({
    sceneStyleKey: input.sceneStyle,
    texts: [dt.prompt, input.baseStyle],
  });
  const followsStyleEarly = Boolean(selectedStyleEarly) && packShotFollowsSelectedStyle(dt.key);
  if (plan.promptOverride) {
    const guardedOverride = applyPackPromptGuards(plan.promptOverride, {
      detailKey: dt.key,
      styleLocked,
      followSelectedStyle: followsStyleEarly,
    });
    const overrideCopy = [input.projectTitle, input.baseStyle, dt.prompt, dt.specText].filter(Boolean).join("\n");
    return [
      guardedOverride,
      followsStyleEarly && selectedStyleEarly && !input.referenceIsStyleSetting ? sceneStyleHint(selectedStyleEarly) : "",
      input.referenceIsStyleSetting || (followsStyleEarly && input.styleReferenceAttached) ? STYLE_REFERENCE_SETTING : "",
      input.portraitAttached ? SEPARATE_STYLE_AND_PORTRAIT : "",
      FIDELITY_EN,
      ...extraPackInstructions({
        detailKey: dt.key,
        category: input.category,
        copy: overrideCopy,
        lockPortrait: input.lockPortrait,
      }),
    ].filter(Boolean).join(" ");
  }
  const infoShot = isInfoShot(dt.key);
  const specText = dt.specText?.trim() ?? "";
  const supplied = dt.prompt && dt.prompt !== dt.key ? withoutSpecText(dt.prompt, specText) : "";
  // Detect the style before stripping its essay out of the shot text.
  const selectedStyle = resolveSelectedStyle({
    sceneStyleKey: input.sceneStyle,
    texts: [supplied, input.baseStyle],
  });
  const scene = allowSceneStyleLighting(dt.key);
  const followsStyle = Boolean(selectedStyle) && packShotFollowsSelectedStyle(dt.key);
  // Info shots are a clean product photo. Spec text is composited afterwards.
  // A selected style sets one shared ground for every pack shot. The style essay itself is not pasted in.
  // in_use and lifestyle both classify usage, so the wider scene keeps the same wearer.
  const usageMode = dt.key === "in_use" || dt.key === "lifestyle"
    ? classifyUsageMode({
      category: input.category,
      texts: [input.projectTitle, input.baseStyle, supplied, specText],
    })
    : null;
  const earsInUse = dt.key === "in_use" && usageMode === "wear_on_ears";
  const earsLifestyle = dt.key === "lifestyle" && usageMode === "wear_on_ears";
  const feetShot = (dt.key === "in_use" || dt.key === "lifestyle") && usageMode === "wear_on_feet";
  const wearOnEars = earsInUse;
  // The left prompt often says the case must stay identical and only the setting may change.
  // That sentence is what makes an earbuds shot match a charging-case still life.
  const userPrompt = infoShot
    ? ""
    : earsInUse || earsLifestyle
      ? stripInUseWearOnEarsBlockers(supplied)
      : stripStyleEssays(supplied);
  const copy = [input.projectTitle, input.baseStyle, supplied, specText].filter(Boolean).join("\n");
  const tplBase = TYPE_TEMPLATES[dt.key];
  const tpl = tplBase ? { ...tplBase, ...packShotTemplatePatch(dt.key, copy) } : undefined;
  const selectedStyleHint = followsStyle && selectedStyle && !input.referenceIsStyleSetting
    ? sceneStyleHint(selectedStyle)
    : "";
  const referenceHint = input.referenceIsStyleSetting || (followsStyle && input.styleReferenceAttached)
    ? STYLE_REFERENCE_SETTING
    : "";
  const catProfile = input.category ? CATEGORY_PROFILES[input.category] : null;
  // Category surface hints are a fallback setting. A selected style replaces them for the whole pack.
  const categoryHint = scene && !followsStyle && !plan.omitCategoryHint && catProfile?.compositionHint
    ? ` ${catProfile.compositionHint}.`
    : "";
  const wantsTextOnImage = !infoShot && /(write|text|label|overlay|render.*word|render.*text|add.*text|写|字|标注|文字|打上|印上|加上字|显示文字)/i.test(userPrompt);
  const usage = dt.key === "lifestyle"
    ? (usageMode ? lifestyleUsageInsert(usageMode) : "")
    : (usageMode ? usageInsert(usageMode, input.category, "en") : "");
  // "Same face as the reference" would point at the style photo when that photo is the second image.
  const identityReference = input.referenceIsStyleSetting
    ? undefined
    : (plan.referenceImageUrl || input.referenceImageUrl);
  // "Same face as the reference" with a case photo tells the model not to add a person.
  const blockCaseIdentity = (earsInUse || earsLifestyle) && !input.lockPortrait;
  const identityLock = !blockCaseIdentity && !(feetShot && input.lockPortrait) && identityReference && !wantsTextOnImage && plan.mode !== "product_macro" && dt.key !== "multi_angle"
    ? " Keep any person visually identical to the reference image — same face, same body, same clothing."
    : "";
  const preserveLettering = infoShot || shotPreservesProductLettering(dt.key);
  const noTextGuard = preserveLettering
    ? ` ${PRESERVE_PRODUCT_LETTERING}`
    : wantsTextOnImage
      ? ""
      : ` CRITICAL: ${BLANKET_TEXT_BAN}, numbers, or writing on the image.`;
  const beautySurfaceGuard = input.category === "beauty" && scene && !followsStyle ? BEAUTY_DARK_SURFACE_GUARD : "";
  const followSetting = followsStyle || Boolean(input.referenceIsStyleSetting);
  const compositionSource = followSetting
    ? styledPackComposition(
      dt.key,
      tpl?.composition ?? "",
      input.referenceIsStyleSetting ? null : (selectedStyle?.key ?? null),
    )
    : (tpl?.composition ?? "");
  const composition = [followSetting ? packShotRole(dt.key) : "", compositionSource].filter(Boolean).join(" ");
  const lighting = followSetting && dt.key !== "compare" ? "" : tpl?.lighting;
  const mood = followSetting ? "" : tpl?.mood;
  const technical = followSetting ? styledPackTechnical(tpl?.technical) : tpl?.technical;
  const note = wearOnEars
    ? userPrompt
    : (userPrompt || (infoShot ? "" : "Professional product photography"));
  const body = [
    composition,
    wearOnEars ? usage : "",
    selectedStyleHint,
    referenceHint,
    categoryHint,
    lighting,
    tpl?.camera,
    mood,
    technical,
    noTextGuard,
    beautySurfaceGuard,
    identityLock,
    wearOnEars ? "" : note,
    wearOnEars ? "" : usage,
    input.portraitAttached ? SEPARATE_STYLE_AND_PORTRAIT : "",
    FIDELITY_EN,
    wearOnEars ? note : "",
  ].filter(Boolean).join(". ").trim();
  const detailStyleReference = dt.key === "detail" && plan.mode === "product_macro" && plan.referenceImageUrl
    ? DETAIL_STYLE_REFERENCE_ONLY
    : "";
  const withMacro = plan.mode === "product_macro"
    ? `${body} ${PRODUCT_MACRO_LOCK}${detailStyleReference ? ` ${detailStyleReference}` : ""}`.trim()
    : body;
  const guarded = applyPackPromptGuards(withMacro, {
    detailKey: dt.key,
    styleLocked,
    followSelectedStyle: followsStyle || Boolean(input.referenceIsStyleSetting),
  });
  const withFidelity = [
    guarded,
    ...extraPackInstructions({
      detailKey: dt.key,
      category: input.category,
      copy,
      lockPortrait: input.lockPortrait,
    }),
    wearOnEars ? wearOnEarsClosingConstraint() : "",
  ].filter(Boolean).join(" ");
  return specText ? withoutSpecText(withFidelity, specText) : withFidelity;
}

/**
 * One moderation id and one debit per pack shot, priced by the selected engine.
 * The debit is taken when that shot starts, not for the whole pack up front.
 * A failed shot is stored as FAILED and only that shot's debit is reversed.
 * A shot that has not started is not labeled prediction_timeout and is not debited.
 * A started shot keeps polling until the pack budget, not a shorter per-shot cap.
 * Later shots are submitted before earlier shots finish, then polled together.
 * If the provider returns an image after that budget, that image is stored
 * and its debit is kept.
 * The same packIdempotencyKey joins this run instead of debiting a second pack.
 * Holds that were taken but not stored are reversed before the handler returns.
 * Identical outputs of one prompt may still share a debit on the single-image path.
 */
export async function generateDetailPack(input: {
  userId: string;
  imageProjectId: string;
  productImageId: string;
  detailTypes: unknown;
  baseStyle?: string;
  referenceImageUrl?: string;
  /**
   * Uploaded style photo. Http(s) or image data. Sent to every shot that
   * follows the selected style. Not the product photo and not the latest result.
   */
  styleReferenceUrl?: string;
  /** 目标语种. Sent when the customer chose a platform language. */
  targetLanguage?: string;
  /** Interface language. Used when no target language was chosen. */
  interfaceLanguage?: string;
  referenceHasPerson?: boolean;
  /** Omitted or true keeps one person across the pack. Only false opts out. */
  lockPerson?: boolean;
  seed?: number;
  category?: string;
  /** Left-side style key. Does not turn style lock on. */
  sceneStyle?: string;
  projectTitle?: string;
  /** Clock for the pack deadline. Tests advance it; production uses Date.now. */
  now?: () => number;
  /** One click. A repeat of this key does not debit or persist another pack. */
  packIdempotencyKey?: string;
  /** Tests skip the real poll gap. Production waits between parallel reads. */
  sleep?: (ms: number) => Promise<void>;
  /** Optional poster overlay. Off unless `enabled` is true. Copy is never sent to the model. */
  poster?: unknown;
  /** 1024 or 2048. Omitted requests stay on 1024. The debit follows this size and the selected engine. */
  outputSize?: unknown;
  /** `vega` or `vega-lite`. Anything else, including an omitted value, stays on Vega 1.5 Pro. */
  engineType?: unknown;
  /**
   * Tests supply the four selling-point layers. Production reads the product photo.
   * One attempt. The pack retries once when this returns null.
   */
  sellingPointWriter?: (request: SellingPointWriteRequest) => Promise<SellingPointLayers | null>;
}): Promise<NextResponse> {
  const shots = detailShotList(input.detailTypes);
  if (shots.length === 0) {
    return NextResponse.json({ error: "detailTypes are required" }, { status: 400 });
  }
  const packEngine = packEngineType(input.engineType);

  const project = await db.imageProject.findUnique({ where: { id: input.imageProjectId } });
  if (!project || project.userId !== input.userId) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  const productImage = await db.productImage.findUnique({ where: { id: input.productImageId } });
  if (!productImage) {
    return NextResponse.json({ error: "Product image not found" }, { status: 404 });
  }

  const packKey = normalizePackIdempotencyKey(input.packIdempotencyKey);
  const releasePackLock = async () => {
    if (!packKey) return;
    try {
      await db.imageProject.update({
        where: { id: input.imageProjectId },
        data: { activePackSettled: true },
      });
    } catch (error) {
      console.error("Failed to release pack lock", error);
    }
  };
  if (packKey) {
    const store: PackLockStore = {
      findProject: async (imageProjectId) => db.imageProject.findUnique({
        where: { id: imageProjectId },
        select: {
          userId: true,
          activePackKey: true,
          activePackStartedAt: true,
          activePackSettled: true,
        },
      }),
      claim: async (claim) => {
        const updated = await db.imageProject.updateMany({
          where: {
            id: claim.imageProjectId,
            userId: claim.userId,
            activePackKey: claim.previousKey,
            activePackSettled: claim.previousSettled,
          },
          data: {
            activePackKey: claim.idempotencyKey,
            activePackStartedAt: claim.now,
            activePackSettled: false,
          },
        });
        return updated.count;
      },
    };
    const claim = await claimProjectPack(store, {
      imageProjectId: input.imageProjectId,
      userId: input.userId,
      idempotencyKey: packKey,
      now: input.now?.(),
    });
    if (claim === "missing") {
      return NextResponse.json({ error: "Project not found" }, { status: 404 });
    }
    if (claim === "join") {
      return NextResponse.json({
        status: "pack_in_progress",
        packIdempotencyKey: packKey,
        poll: true,
      }, { status: 202 });
    }
  }

  const fragments = generationStaticFragments();
  const posterRequested = Boolean(
    input.poster && typeof input.poster === "object" && (input.poster as { enabled?: unknown }).enabled === true,
  );
  const posterLines = posterRequested ? posterCopyLines((input.poster as { copy?: unknown }).copy) : [];
  const gates = [];
  for (let index = 0; index < shots.length; index += 1) {
    const shot = shots[index];
    const gate = await screenGenerationPrompts({
      userId: input.userId,
      prompts: [
        ...promptsForModeration(
          { prompt: shot.prompt, baseStyle: input.baseStyle, detailTypes: [shot] },
          fragments,
        ),
        ...(index === 0 ? posterLines : []),
      ],
      placeholder: SCREEN_PLACEHOLDERS.generate,
      combine: true,
      externalSuffix: `pack-${index}-${shot.key}`,
    });
    const blocked = moderationHttpResponse(gate);
    if (blocked) {
      await releasePackLock();
      return blocked;
    }
    gates.push(gate);
  }

  const isR2Image = productImage.s3Key && (productImage.s3Key.startsWith("products/") || productImage.s3Key.startsWith("generated/"));
  const rawBatchUrl = isR2Image
    ? await getSignedGetUrl(productImage.s3Key, 3600).catch(() => productImage.originalUrl)
    : productImage.originalUrl;
  const sharedImageUrl = await prepareReferenceImage(rawBatchUrl);
  if (!isVegaImageEntry(sharedImageUrl)) {
    console.warn(JSON.stringify({
      event: "vega_image_dropped",
      slot: "images[0]",
      reason: "illegal_entry",
      locator: redactImageLocator(sharedImageUrl),
    }));
    await releasePackLock();
    return NextResponse.json({
      error: "invalid_product_image",
      message: packFailureReasonLabel("invalid_product_image", "zh"),
    }, { status: 400 });
  }

  const resolvePackSource = (url: string) => resolveReferenceSource({
    referenceUrl: url,
    lookupGeneratedFile: async (id) => {
      const image = await db.generatedImage.findUnique({
        where: { id },
        select: { s3Key: true, url: true, project: { select: { userId: true } } },
      });
      if (!image?.project || image.project.userId !== input.userId) return null;
      return { s3Key: image.s3Key, url: image.url };
    },
    signKey: (s3Key) => getSignedGetUrl(s3Key, 3600),
  });
  const preparedReference = await preparePackReferenceImage({
    productSourceUrl: rawBatchUrl,
    productImageUrl: sharedImageUrl,
    referenceImageUrl: input.referenceImageUrl,
    prepare: prepareReferenceImage,
    resolveSource: resolvePackSource,
  });
  if (preparedReference.dropped) {
    console.warn(JSON.stringify({
      event: "vega_image_dropped",
      slot: "images[1]",
      reason: preparedReference.dropped,
      locator: preparedReference.locator,
    }));
  }
  const referenceForPack = preparedReference.referenceImageUrl;
  const preparedStyle = input.styleReferenceUrl?.trim()
    ? await preparePackReferenceImage({
      productSourceUrl: rawBatchUrl,
      productImageUrl: sharedImageUrl,
      referenceImageUrl: input.styleReferenceUrl,
      prepare: prepareReferenceImage,
      resolveSource: resolvePackSource,
    })
    : null;
  if (preparedStyle?.dropped) {
    console.warn(JSON.stringify({
      event: "vega_image_dropped",
      slot: "images[1]",
      reason: preparedStyle.dropped,
      locator: preparedStyle.locator,
    }));
  }
  const styleForPack = preparedStyle?.referenceImageUrl;

  try {
    getProvider(packEngine);
  } catch {
    await releasePackLock();
    return NextResponse.json({
      error: "engine_unavailable",
      message: vegaVariantUnavailableMessage(packEngine),
    }, { status: 400 });
  }

  const generationId = packKey ?? crypto.randomUUID();

  await db.imageProject.update({
    where: { id: input.imageProjectId },
    data: { status: "GENERATING", title: input.projectTitle || undefined },
  });

  const now = input.now ?? Date.now;
  const sleep = input.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  // Close out before the Hobby 300s kill. Shots that never start are not timeouts.
  const packDeadline = now() + PACK_BUDGET_MS;

  type Attempt = {
    key: string;
    prompt: string;
    specText: string;
    engine: string;
    modelVersion?: string;
    hold: DebitHold | null;
    predictionId?: string;
    outputs?: Array<{ url: string }>;
    error?: string;
  };

  const generated: Array<{ key: string; url: string; label: string; id: string; unlettered?: boolean }> = [];
  const failed: Array<{ key: string; reason: string; creditsRefunded: boolean; charged: boolean }> = [];
  const posters: Array<{
    key: string;
    url: string;
    label: string;
    id: string;
    sourceId: string;
    market: string;
    template: string;
    fallback: string | null;
  }> = [];
  const posterFailed: Array<{ key: string; sourceId: string; reason: string; market: string }> = [];
  let creditsRefunded = 0;
  let creditsCharged = 0;
  /** Debits taken for a shot that is not stored yet. Cleared on store or refund. */
  const unsettled = new Map<string, DebitHold>();
  const packRows: Array<{ id: string; generationMeta: Record<string, unknown> }> = [];
  let vegaModelVersion: string | undefined;
  const personLocked = personLockEnabled(input.lockPerson);
  /** A supplied face, or the first generated frame in this pack that actually contains a person. */
  let portraitUrl = personLocked && input.referenceHasPerson
    ? referenceForPack
    : undefined;
  /** Candidate shot whose result may become the portrait. Cleared when that frame has no person. */
  let anchorKey: string | undefined;

  function shotContext(shot: { prompt: string }) {
    return [input.projectTitle, input.baseStyle, shot.prompt].filter(Boolean).join("\n");
  }

  function shotPeople(shot: { key: string; prompt: string }) {
    return shotIncludesPerson({
      detailKey: shot.key,
      category: input.category,
      contextText: shotContext(shot),
    });
  }

  function trackHold(hold: DebitHold | null) {
    if (hold) unsettled.set(hold.transactionId, hold);
  }

  function forgetHold(hold: DebitHold | null) {
    if (hold) unsettled.delete(hold.transactionId);
  }

  function planShot(shot: { key: string; prompt: string; specText: string }) {
    const people = shotPeople(shot);
    const usePortrait = Boolean(personLocked && people && portraitUrl);
    const plan = planPackShot({
      detailKey: shot.key,
      category: input.category,
      productImageUrl: sharedImageUrl,
      referenceImageUrl: referenceForPack,
      portraitImageUrl: usePortrait ? portraitUrl : undefined,
      referenceHasPerson: input.referenceHasPerson,
      contextText: shotContext(shot),
    });
    // The uploaded style photo is the setting for every styled shot, including
    // the beauty person close-up. It is not the product or the latest result.
    const styleWins = Boolean(styleForPack) && packShotFollowsSelectedStyle(shot.key);
    // The style photo occupies the second image. A person shot keeps its
    // portrait as a third image instead of dropping the face.
    let portraitImageUrl: string | undefined;
    if (styleWins && styleForPack) {
      const personImage = usePortrait
        ? portraitUrl
        : plan.mode === "beauty_person_closeup"
          ? (portraitUrl || plan.referenceImageUrl)
          : undefined;
      if (
        personImage
        && isVegaImageEntry(personImage)
        && !sameVegaAsset(personImage, styleForPack)
        && !sameVegaAsset(personImage, sharedImageUrl)
      ) {
        portraitImageUrl = personImage;
      }
      plan.referenceImageUrl = styleForPack;
      if (plan.mode === "beauty_person_closeup") plan.promptOverride = BEAUTY_CLOSEUP_ROLE;
    }
    const picked = getEngineForDetailType(packEngine);
    const modelVersion = modelVersionForEngine(picked.engine, picked.provider as { model?: string });
    if (modelVersion) vegaModelVersion = modelVersion;
    return {
      plan,
      portraitImageUrl,
      prompt: assemblePackPrompt(shot, plan, {
        ...input,
        lockPortrait: portraitImageUrl ? true : (styleWins ? false : usePortrait),
        styleReferenceAttached: styleWins,
        referenceIsStyleSetting: styleWins,
        portraitAttached: Boolean(portraitImageUrl),
      }),
      engine: picked.engine,
      modelVersion,
      provider: picked.provider,
    };
  }

  function shotMeta(attempt: Attempt, extra?: Record<string, unknown>): Record<string, unknown> {
    return {
      sourceType: "detail",
      detailKey: attempt.key,
      packId: generationId,
      ...(attempt.hold
        ? { creemDebit: { accountId: attempt.hold.accountId, transactionId: attempt.hold.transactionId } }
        : {}),
      ...extra,
    };
  }

  function rememberPackRow(created: { id?: string } | null | undefined, generationMeta: Record<string, unknown>) {
    if (created?.id) packRows.push({ id: created.id, generationMeta });
  }

  async function settleFailure(attempt: Attempt, reason: string) {
    const charged = Boolean(attempt.hold);
    const refunded = attempt.hold ? (await refundGenerationDebit(attempt.hold)).reversed : false;
    forgetHold(attempt.hold);
    if (refunded) creditsRefunded += attempt.hold?.amount ?? 0;
    const message = reason.slice(0, 500) || "generation_failed";
    const meta = shotMeta(attempt, refunded ? { creditsRefunded: true } : {});
    try {
      const created = await db.generatedImage.create({
        data: {
          imageProjectId: input.imageProjectId,
          productImageId: input.productImageId,
          s3Key: "failed",
          url: "",
          promptUsed: attempt.prompt,
          aiProvider: attempt.engine,
          ...(attempt.modelVersion ? { modelVersion: attempt.modelVersion } : {}),
          status: "FAILED",
          errorMessage: message,
          completedAt: new Date(),
          generationMeta: meta as Prisma.InputJsonValue,
        },
      });
      rememberPackRow(created, meta);
      await db.task.create({
        data: {
          imageProjectId: input.imageProjectId,
          productImageId: input.productImageId,
          engineType: attempt.engine,
          status: "FAILED",
          errorMessage: message,
          generationMeta: meta as Prisma.InputJsonValue,
        },
      });
    } catch (error) {
      console.error("Failed to persist pack failure", error);
    }
    failed.push({ key: attempt.key, reason: message, creditsRefunded: refunded, charged });
  }

  async function storePosterVersion(
    attempt: Attempt,
    sourceId: string,
    source: Buffer | undefined,
    sourceStored: boolean,
    posterJob: NonNullable<ReturnType<typeof parsePosterJob>>,
  ) {
    const fail = async (reason: string, existingId?: string) => {
      posterFailed.push({ key: attempt.key, sourceId, reason, market: posterJob.market });
      const data = {
        status: "FAILED" as const,
        errorMessage: reason,
        url: "",
        s3Key: "failed",
        completedAt: new Date(),
      };
      try {
        if (existingId) {
          await db.generatedImage.update({ where: { id: existingId }, data });
          return;
        }
        await db.generatedImage.create({
          data: {
            ...data,
            imageProjectId: input.imageProjectId,
            productImageId: input.productImageId,
            promptUsed: attempt.prompt,
            aiProvider: attempt.engine,
            ...(attempt.modelVersion ? { modelVersion: attempt.modelVersion } : {}),
            generationMeta: {
              ...shotMeta(attempt),
              posterRole: "poster",
              posterSourceId: sourceId,
              unlettered: false,
              market: posterJob.market,
              copy: posterJob.copy,
            } as unknown as Prisma.InputJsonValue,
          },
        });
      } catch (error) {
        console.error("Failed to record poster overlay failure", error);
      }
    };

    if (!source || !sourceStored || !sourceId) {
      await fail("poster_source_unavailable");
      return;
    }

    let rendered: Awaited<ReturnType<typeof composePoster>>;
    try {
      rendered = await composePoster(source, posterJob);
    } catch (error) {
      console.error(`Poster overlay failed: ${error instanceof Error ? error.message : "poster_overlay_failed"}`);
      await fail(posterFailureCode(error));
      return;
    }
    if (!rendered) return;

    const posterMeta = {
      ...shotMeta(attempt),
      posterRole: "poster",
      posterSourceId: sourceId,
      unlettered: false,
      market: posterJob.market,
      template: rendered.template,
      requestedTemplate: posterJob.template,
      fallback: rendered.fallback,
      copy: posterJob.copy,
    };
    let posterId = "";
    try {
      const created = await db.generatedImage.create({
        data: {
          imageProjectId: input.imageProjectId,
          productImageId: input.productImageId,
          s3Key: "pending",
          url: "",
          promptUsed: attempt.prompt,
          aiProvider: attempt.engine,
          ...(attempt.modelVersion ? { modelVersion: attempt.modelVersion } : {}),
          status: "SUCCEEDED",
          completedAt: new Date(),
          generationMeta: posterMeta as unknown as Prisma.InputJsonValue,
        },
      });
      posterId = created?.id ? String(created.id) : "";
      if (!posterId || !hasS3Config()) {
        await fail("poster_not_persisted", posterId || undefined);
        return;
      }
      const uploaded = await uploadBuffer(rendered.buffer, "image/png", "generated/");
      await db.generatedImage.update({
        where: { id: posterId },
        data: { url: uploaded.publicUrl, s3Key: uploaded.s3Key, status: "SUCCEEDED" },
      });
      posters.push({
        key: attempt.key,
        url: uploaded.publicUrl,
        label: attempt.key,
        id: posterId,
        sourceId,
        market: posterJob.market,
        template: rendered.template,
        fallback: rendered.fallback,
      });
    } catch (error) {
      console.error("Failed to store poster version", error);
      await fail("poster_not_persisted", posterId || undefined);
    }
  }

  async function rememberPortrait(attempt: Attempt, providerUrl: string) {
    if (!personLocked || portraitUrl || !anchorKey || attempt.key !== anchorKey || !providerUrl) return;
    const hasPerson = await frameContainsPerson(providerUrl);
    if (hasPerson) {
      portraitUrl = providerUrl;
      return;
    }
    // A case or empty frame is not a face. The next person shot may establish one.
    anchorKey = undefined;
  }

  async function storeSuccess(attempt: Attempt, providerUrl: string) {
    await rememberPortrait(attempt, providerUrl);
    const posterJob = attempt.key === "selling_points" ? null : parsePosterJob(input.poster, attempt.key);
    const spec = posterJob ? "" : (isInfoShot(attempt.key) && attempt.key !== "selling_points"
      ? captionSpecText(attempt.specText)
      : "");
    let sellingLayers: SellingPointLayers | null = null;
    let captioned: Buffer | undefined;
    let source: Buffer | undefined;
    if (attempt.key === "selling_points") {
      sellingLayers = layersFromPosterFields(input.poster);
      try {
        source = await fetchImageBuffer(providerUrl, 12_000);
      } catch (error) {
        console.error(`Selling-point image read failed: ${error instanceof Error ? error.message : "caption_overlay_failed"}`);
        source = undefined;
      }
      const sellingLanguage = resolveSellingPointLanguage({
        targetLanguage: input.targetLanguage,
        interfaceLanguage: input.interfaceLanguage,
      });
      if (!sellingLayers) {
        const writer = input.sellingPointWriter ?? writeSellingPointLayersFromImage;
        const request: SellingPointWriteRequest = {
          image: source ?? Buffer.alloc(0),
          language: sellingLanguage,
          productTitle: input.projectTitle,
          basis: sellingPointBasis({ specText: attempt.specText, baseStyle: input.baseStyle }),
        };
        // One retry. A second miss is not an unlettered success and is not "poster switch off".
        sellingLayers = source ? await writer(request) : null;
        if (!sellingLayers && source) sellingLayers = await writer(request);
      }
      if (!source) {
        await settleFailure(attempt, sellingLayers ? "caption_overlay_failed" : SELLING_POINT_COPY_UNQUALIFIED);
        return;
      }
      if (!sellingLayers) {
        await settleFailure(attempt, SELLING_POINT_COPY_UNQUALIFIED);
        return;
      }
      try {
        const plate = await renderSellingPointPlate(source, sellingLayers, sellingLanguage);
        const roles = plate.lines.map((line) => line.role);
        if (!roles.includes("title1") || !roles.includes("title2") || roles.filter((role) => role.startsWith("point") && !role.endsWith("sub")).length < 3) {
          await settleFailure(attempt, SELLING_POINT_COPY_UNQUALIFIED);
          return;
        }
        captioned = plate.buffer;
      } catch (error) {
        const message = error instanceof Error ? error.message : "poster_overlay_failed";
        console.error(`Selling-point plate failed: ${message}`);
        await settleFailure(attempt, message === CAPTION_GLYPHS_MISSING ? CAPTION_GLYPHS_MISSING : "poster_overlay_failed");
        return;
      }
    } else if (spec || posterJob) {
      try {
        source = await fetchImageBuffer(providerUrl, 12_000);
      } catch (error) {
        if (spec) {
          const message = error instanceof Error ? error.message : "caption_overlay_failed";
          console.error(`Spec caption overlay failed: ${message}`);
          await settleFailure(attempt, "caption_overlay_failed");
          return;
        }
        source = undefined;
      }
    }
    if (spec && source) {
      try {
        captioned = await compositeSpecCaption(source, spec);
      } catch (error) {
        const message = error instanceof Error ? error.message : "caption_overlay_failed";
        console.error(`Spec caption overlay failed: ${message}`);
        await settleFailure(attempt, "caption_overlay_failed");
        return;
      }
    }

    const meta = shotMeta(attempt, {
      ...(posterJob ? { posterRole: "original", unlettered: true, market: posterJob.market } : {}),
      ...(sellingLayers ? { sellingPointLayers: sellingLayers } : {}),
    });
    const created = await db.generatedImage.create({
      data: {
        imageProjectId: input.imageProjectId,
        productImageId: input.productImageId,
        s3Key: providerUrl,
        url: providerUrl,
        promptUsed: attempt.prompt,
        aiProvider: attempt.engine,
        ...(attempt.modelVersion ? { modelVersion: attempt.modelVersion } : {}),
        status: "SUCCEEDED",
        completedAt: new Date(),
        generationMeta: meta as Prisma.InputJsonValue,
      },
    });
    rememberPackRow(created, meta);
    const imageId = created?.id ? String(created.id) : "";

    let finalUrl = providerUrl;
    if (imageId) {
      try {
        finalUrl = await postProcessImage(
          providerUrl,
          "image/png",
          imageId,
          captioned ?? (posterJob && source ? source : undefined),
        );
      } catch (error) {
        const message = error instanceof Error ? error.message : "persist_failed";
        console.error(`Pack image persistence failed: ${message}`);
        finalUrl = providerUrl;
      }
    }

    // A caption that never landed in our storage must not look like a finished image.
    if ((spec || sellingLayers) && finalUrl === providerUrl) {
      const refunded = attempt.hold ? (await refundGenerationDebit(attempt.hold)).reversed : false;
      forgetHold(attempt.hold);
      if (refunded) creditsRefunded += attempt.hold?.amount ?? 0;
      if (imageId) {
        try {
          await db.generatedImage.update({
            where: { id: imageId },
            data: {
              status: "FAILED",
              errorMessage: "caption_not_persisted",
              url: "",
              s3Key: "failed",
            },
          });
        } catch (error) {
          console.error("Failed to record caption persistence failure", error);
        }
      }
      failed.push({
        key: attempt.key,
        reason: "caption_not_persisted",
        creditsRefunded: refunded,
        charged: Boolean(attempt.hold),
      });
      return;
    }

    forgetHold(attempt.hold);
    if (imageId && finalUrl !== providerUrl) {
      try {
        await db.generatedImage.update({
          where: { id: imageId },
          data: {
            status: "SUCCEEDED",
            url: finalUrl,
            completedAt: new Date(),
          },
        });
      } catch (error) {
        console.error("Failed to mark pack image succeeded", error);
      }
    }
    generated.push({
      key: attempt.key,
      url: finalUrl,
      label: attempt.key,
      id: imageId,
      ...(posterJob && !sellingLayers && finalUrl !== providerUrl ? { unlettered: true } : {}),
    });
    if (posterJob) {
      await storePosterVersion(attempt, imageId, source, finalUrl !== providerUrl, posterJob);
    }
    if (attempt.hold) creditsCharged += attempt.hold.amount;
    try {
      await db.task.create({
        data: {
          imageProjectId: input.imageProjectId,
          productImageId: input.productImageId,
          engineType: attempt.engine,
          status: "SUCCEEDED",
          resultUrl: finalUrl,
          predictionId: attempt.predictionId,
          generationMeta: meta as Prisma.InputJsonValue,
        },
      });
    } catch (error) {
      console.error("Failed to persist pack task", error);
    }
  }

  let chargeBlocked: NextResponse | null = null;
  const inflight: Array<{ attempt: Attempt; provider: ReturnType<typeof getProvider> }> = [];
  let anchorInflight: { attempt: Attempt; provider: ReturnType<typeof getProvider> } | null = null;

  async function pollInflight(
    pending: Array<{ attempt: Attempt; provider: ReturnType<typeof getProvider> }>,
  ) {
    const reads = await Promise.all(pending.map(async (item) => {
      try {
        const result = await item.provider.getPrediction(item.attempt.predictionId!);
        return { item, result, error: null as string | null };
      } catch (error) {
        return {
          item,
          result: null,
          error: error instanceof Error ? error.message : "prediction_failed",
        };
      }
    }));
    const still: typeof pending = [];
    for (const read of reads) {
      if (read.error || !read.result) {
        await settleFailure(read.item.attempt, read.error || "prediction_failed");
        continue;
      }
      const url = read.result.outputs?.[0]?.url || "";
      if (url) {
        try {
          await storeSuccess(read.item.attempt, url);
        } catch (error) {
          await settleFailure(read.item.attempt, error instanceof Error ? error.message : "result_not_stored");
        }
        continue;
      }
      if (read.result.status === "failed" || read.result.error) {
        await settleFailure(read.item.attempt, read.result.error || "no_output");
        continue;
      }
      still.push(read.item);
    }
    return still;
  }

  async function waitForAnchorPortrait() {
    if (portraitUrl || !anchorInflight) return;
    let pending = [anchorInflight];
    anchorInflight = null;
    while (pending.length > 0 && !portraitUrl && now() < packDeadline) {
      pending = await pollInflight(pending);
      if (portraitUrl || pending.length === 0) break;
      if (packDeadline - now() < 1) break;
      await sleep(2_000);
    }
    if (pending.length > 0) inflight.push(...pending);
  }

  try {
    for (let index = 0; index < shots.length; index += 1) {
      const shot = shots[index];
      const people = shotPeople(shot);
      if (personLocked && people && shot.key !== anchorKey && !portraitUrl && anchorInflight) {
        await waitForAnchorPortrait();
      }
      if (personLocked && !portraitUrl && !anchorKey && people && isPortraitAnchor(shot.key)) {
        anchorKey = shot.key;
      }
      const planned = planShot(shot);
      const baseAttempt = {
        key: shot.key,
        prompt: planned.prompt,
        specText: shot.specText,
        engine: planned.engine,
        modelVersion: planned.modelVersion,
      };

      if (packDeadline - now() < MIN_START_MS) {
        await settleFailure({ ...baseAttempt, hold: null }, NOT_STARTED_REASON);
        continue;
      }

      let hold: DebitHold | null = null;
      if (creemModerationMode() !== "off") {
        const charged = await chargeScreenedGeneration({
          userId: input.userId,
          gate: gates[index],
          imageCount: 1,
          creditAmount: creditsPerSuccessfulImage(packEngine, input.outputSize),
          reference: `gen:${generationId}:${index}:${shot.key}`,
          idempotencyKey: `debit:${generationId}:${index}:${shot.key}`,
        });
        if (!charged.ok) {
          const message = charged.error;
          for (let rest = index; rest < shots.length; rest += 1) {
            const restShot = shots[rest];
            const restPlan = rest === index ? planned : planShot(restShot);
            await settleFailure({
              key: restShot.key,
              prompt: restPlan.prompt,
              specText: restShot.specText,
              engine: restPlan.engine,
              modelVersion: restPlan.modelVersion,
              hold: null,
            }, message);
          }
          if (generated.length === 0) chargeBlocked = spendErrorResponse(charged);
          break;
        }
        hold = charged.hold;
        trackHold(hold);
      }

      let attempt: Attempt;
      try {
        const sized = resolveOutputSize(input.outputSize, shot.key);
        let referenceImageUrl = planned.plan.referenceImageUrl;
        if (referenceImageUrl && (
          !isVegaImageEntry(referenceImageUrl)
          || sameVegaAsset(referenceImageUrl, planned.plan.productImageUrl)
        )) {
          if (!isVegaImageEntry(referenceImageUrl)) {
            console.warn(JSON.stringify({
              event: "vega_image_dropped",
              slot: "images[1]",
              reason: "illegal_entry",
              locator: redactImageLocator(referenceImageUrl),
            }));
          }
          referenceImageUrl = undefined;
        }
        const prediction = await planned.provider.createPrediction({
          prompt: planned.prompt,
          productImageUrl: planned.plan.productImageUrl,
          referenceImageUrl,
          portraitImageUrl: planned.portraitImageUrl,
          numOutputs: 1,
          width: sized.width,
          height: sized.height,
          seed: input.seed || undefined,
        });
        attempt = {
          ...baseAttempt,
          hold,
          predictionId: prediction.predictionId,
          outputs: prediction.outputs,
        };
      } catch (error) {
        attempt = {
          ...baseAttempt,
          hold,
          error: error instanceof Error ? error.message : "prediction_failed",
        };
      }

      if (attempt.error || !attempt.predictionId) {
        await settleFailure(attempt, attempt.error || "prediction_failed");
        continue;
      }

      const syncUrl = attempt.outputs?.[0]?.url;
      if (syncUrl) {
        try {
          await storeSuccess(attempt, syncUrl);
        } catch (error) {
          await settleFailure(attempt, error instanceof Error ? error.message : "result_not_stored");
        }
        continue;
      }

      // The portrait anchor stays out of the shared poll until a later people
      // shot needs its face, or until the rest of the pack is submitted.
      if (attempt.key === anchorKey && !portraitUrl) {
        anchorInflight = { attempt, provider: planned.provider };
        continue;
      }
      // Submit the rest of this pack before waiting on this shot.
      inflight.push({ attempt, provider: planned.provider });
    }

    if (anchorInflight) {
      inflight.push(anchorInflight);
      anchorInflight = null;
    }

    let pending = inflight;
    if (pending.length > 0) {
      pending = await pollInflight(pending);
      while (pending.length > 0 && now() < packDeadline) {
        await sleep(2_000);
        pending = await pollInflight(pending);
      }
      if (pending.length > 0) {
        const late = await Promise.all(pending.map(async (item) => {
          try {
            const result = await item.provider.getPrediction(item.attempt.predictionId!);
            return { item, result };
          } catch (error) {
            console.error("Pack late prediction read failed", error);
            return { item, result: null };
          }
        }));
        for (const read of late) {
          const url = read.result?.outputs?.[0]?.url || "";
          if (url) {
            try {
              await storeSuccess(read.item.attempt, url);
            } catch (error) {
              await settleFailure(read.item.attempt, error instanceof Error ? error.message : "result_not_stored");
            }
            continue;
          }
          if (read.result && (read.result.status === "failed" || read.result.error)) {
            await settleFailure(read.item.attempt, read.result.error || "no_output");
            continue;
          }
          await settleFailure(read.item.attempt, "prediction_timeout");
        }
      }
    }
  } finally {
    for (const hold of unsettled.values()) {
      const refunded = (await refundGenerationDebit(hold)).reversed;
      if (refunded) creditsRefunded += hold.amount;
    }
    unsettled.clear();
  }

  const creditsNotCharged = failed.filter((shot) => !shot.charged).length;
  const packCredit = {
    id: generationId,
    finishedAt: new Date().toISOString(),
    requested: shots.length,
    completed: generated.length,
    creditsCharged,
    creditsRefunded,
    creditsNotCharged,
    failed,
  };
  for (const row of packRows) {
    try {
      await db.generatedImage.update({
        where: { id: row.id },
        data: {
          generationMeta: { ...row.generationMeta, packCredit } as Prisma.InputJsonValue,
        },
      });
    } catch (error) {
      console.error("Failed to persist pack credit summary", error);
    }
  }

  // Same close-out for a blocked first debit and for a pack that produced nothing.
  // Otherwise the early 402 leaves the project on GENERATING.
  const pendingCount = await db.task.count({
    where: { imageProjectId: input.imageProjectId, status: { in: ["PENDING", "PROCESSING"] } },
  });
  const lockFlag = packKey ? { activePackSettled: true as const } : {};
  if (pendingCount === 0) {
    await db.imageProject.update({
      where: { id: input.imageProjectId },
      data: generated.length > 0
        ? { status: "GENERATED", errorMessage: null, ...lockFlag }
        : { status: "FAILED", errorMessage: failed[0]?.reason || "All predictions failed", ...lockFlag },
    });
  } else if (packKey) {
    await releasePackLock();
  }

  const engineFields = vegaModelVersion
    ? { engine: packEngine, modelVersion: vegaModelVersion }
    : {};

  if (chargeBlocked && generated.length === 0) {
    const spend = await chargeBlocked.json() as Record<string, unknown>;
    return NextResponse.json({
      ...spend,
      generated,
      failed,
      requested: shots.length,
      completed: 0,
      count: 0,
      creditsCharged,
      creditsRefunded,
      creditsNotCharged,
      ...(posterRequested ? { posters, posterFailed } : {}),
      ...engineFields,
    }, { status: chargeBlocked.status });
  }

  const body = {
    generated,
    failed,
    requested: shots.length,
    completed: generated.length,
    count: generated.length,
    creditsCharged,
    creditsRefunded,
    creditsNotCharged,
    ...(posterRequested ? { posters, posterFailed } : {}),
    ...engineFields,
  };
  if (generated.length === 0) {
    return NextResponse.json(
      { error: "generation_failed", message: failed[0]?.reason || "All predictions failed", ...body },
      { status: 500 },
    );
  }
  return NextResponse.json(body);
}

export async function POST(req: Request) {
  // Anchor the Vega hero deadline here so setup and polling share one 270s budget.
  const requestStartedAt = Date.now();
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const userId = session.user.id;

  const {
    imageProjectId,
    productImageId,
    promptTemplateId,
    brandPresetId,
    prompt: customPrompt,
    numOutputs: customNumOutputs,
    engineType = "vega",
    targetPlatform,
    title: projectTitle,
    detailType,
    detailTypes, // batch detail types: [{ key, prompt }]
    baseStyle,
    referenceImageUrl,
    styleReferenceUrl,
    targetLanguage,
    interfaceLanguage,
    referenceHasPerson,
    lockPerson,
    seed,
    category, // product category for template matching
    sceneStyle,
    packIdempotencyKey,
    poster,
    outputSize,
  } = await req.json();

  if (Array.isArray(detailTypes) && detailTypes.length > 0) {
    if (!imageProjectId || !productImageId) {
      return NextResponse.json(
        { error: "imageProjectId and productImageId are required" },
        { status: 400 },
      );
    }
    return generateDetailPack({
      userId,
      imageProjectId,
      productImageId,
      detailTypes,
      baseStyle,
      referenceImageUrl,
      styleReferenceUrl: typeof styleReferenceUrl === "string" ? styleReferenceUrl : undefined,
      targetLanguage: typeof targetLanguage === "string" ? targetLanguage : undefined,
      interfaceLanguage: typeof interfaceLanguage === "string" ? interfaceLanguage : undefined,
      sceneStyle: typeof sceneStyle === "string" ? sceneStyle : undefined,
      referenceHasPerson: typeof referenceHasPerson === "boolean" ? referenceHasPerson : undefined,
      lockPerson: typeof lockPerson === "boolean" ? lockPerson : undefined,
      seed: typeof seed === "number" ? seed : undefined,
      category: typeof category === "string" ? category : undefined,
      projectTitle,
      packIdempotencyKey: typeof packIdempotencyKey === "string" ? packIdempotencyKey : undefined,
      poster,
      outputSize,
      engineType,
    });
  }

  if (singleImageRunExceedsCap(customNumOutputs)) {
    return NextResponse.json(
      { error: "quantity_cap", max: SINGLE_IMAGE_RUN_MAX },
      { status: 400 },
    );
  }

  // Track which engine will actually be used (may fall back to flux at resolve time)
  let actualEngine = engineType;

  if (!imageProjectId || !productImageId) {
    return NextResponse.json(
      { error: "imageProjectId and productImageId are required" },
      { status: 400 }
    );
  }

  // Screen before any task, queue, debit, or model call. Static templates are
  // stripped. A request with no user text is still screened via a placeholder.
  const moderation = await screenGenerationPrompts({
    userId,
    prompts: promptsForModeration(
      { prompt: customPrompt, baseStyle, detailTypes },
      generationStaticFragments(),
    ),
    placeholder: SCREEN_PLACEHOLDERS.generate,
    combine: true,
  });
  const blocked = moderationHttpResponse(moderation);
  if (blocked) return blocked;

  const generationId = crypto.randomUUID();
  let hold: DebitHold | null = null;
  let spendTier: PlanTier = "FREE";
  let producedCount = 0;

  async function charge(imageCount: number, creditAmount = imageCount): Promise<NextResponse | null> {
    if (creemModerationMode() === "off") {
      spendTier = await localPlanTier(userId);
      return null;
    }
    const result = await chargeScreenedGeneration({
      userId,
      gate: moderation,
      imageCount,
      creditAmount,
      reference: `gen:${generationId}`,
      idempotencyKey: `debit:${generationId}`,
    });
    if (!result.ok) return spendErrorResponse(result);
    hold = result.hold;
    spendTier = result.tier;
    return null;
  }

  async function fail(response: NextResponse): Promise<NextResponse> {
    const current = hold;
    // A partial success keeps the debit. One moderation id cannot be reused
    // to re-debit only the images that succeeded.
    if (!current || producedCount > 0) return response;
    const refund = await refundGenerationDebit(current);
    return withRefundFlag(response, refund);
  }

  const withDebit = (base: { sourceType: string; detailKey?: string }): Prisma.InputJsonValue => {
    const current = hold;
    if (!current) return base;
    return {
      ...base,
      creemDebit: { accountId: current.accountId, transactionId: current.transactionId },
    };
  };

  // Verify project ownership
  const project = await db.imageProject.findUnique({
    where: { id: imageProjectId },
  });
  if (!project || project.userId !== userId) {
    return NextResponse.json({ error: "Project not found" }, { status: 404 });
  }

  // Double-click guard — skip when using batch detailTypes (multiple types intentionally)
  if (!detailTypes || detailTypes.length === 0) {
    const existing = await db.task.findFirst({
      where: {
        imageProjectId,
        productImageId,
        status: { in: ["PENDING", "PROCESSING"] },
      },
    });
    if (existing) {
      return NextResponse.json(
        { error: "already_generating", taskId: existing.id },
        { status: 409 }
      );
    }
  }

  // Get product image
  const productImage = await db.productImage.findUnique({
    where: { id: productImageId },
  });
  if (!productImage) {
    return NextResponse.json(
      { error: "Product image not found" },
      { status: 404 }
    );
  }

  // Generate a public presigned URL so Replicate/DeepSeek can access the image.
  // Compress the reference to ≤1MP first — Replicate flux-2-pro bills per input MP,
  // and full-res uploads (avg 3.35MP) were costing ~$0.05/image in input fees.
  const isR2Image = productImage.s3Key && (productImage.s3Key.startsWith("products/") || productImage.s3Key.startsWith("generated/"));
  const rawSharedUrl = isR2Image
    ? await getSignedGetUrl(productImage.s3Key, 3600).catch(() => productImage.originalUrl)
    : productImage.originalUrl;
  const sharedImageUrl = await prepareReferenceImage(rawSharedUrl);

  // Prompt resolution
  let prompt = "Professional product photography, studio lighting, high quality";
  if (detailType && TYPE_TEMPLATES[detailType]) {
    const tpl = TYPE_TEMPLATES[detailType];
    const shotKey = String(detailType);
    const selected = resolveSelectedStyle({
      sceneStyleKey: typeof sceneStyle === "string" ? sceneStyle : null,
      texts: [
        typeof baseStyle === "string" ? baseStyle : "",
        typeof customPrompt === "string" ? customPrompt : "",
      ],
    });
    const followsStyle = Boolean(selected) && packShotFollowsSelectedStyle(shotKey);
    const composition = followsStyle
      ? styledPackComposition(shotKey, tpl.composition, selected?.key ?? null)
      : tpl.composition;
    const lighting = followsStyle && shotKey !== "compare" ? "" : tpl.lighting;
    const mood = followsStyle ? "" : tpl.mood;
    const technical = followsStyle ? styledPackTechnical(tpl.technical) : tpl.technical;
    prompt = [
      prompt,
      followsStyle ? packShotRole(shotKey) : "",
      composition,
      followsStyle && selected ? sceneStyleHint(selected) : "",
      lighting,
      tpl.camera,
      mood,
      technical,
    ].filter(Boolean).join(". ");
    if (!followsStyle && typeof baseStyle === "string" && baseStyle.trim() && allowSceneStyleLighting(shotKey)) {
      // Unstyled scene shots may still take a loose lighting note. Seed still goes to the provider.
      prompt = `${prompt}. Use this lighting and color style as a loose guide: ${baseStyle}. Vary the camera angle, product distance, and composition between frames. Same product, same mood, different perspective each time.`;
    } else if (!followsStyle && !allowSceneStyleLighting(shotKey)) {
      prompt = `${prompt}. ${NO_SCENE_STYLE_ON_NON_SCENE}`;
    }
    // Text overlay is handled client-side via Canvas — not requested in prompt
  } else if (customPrompt) {
    prompt = customPrompt;
  } else if (promptTemplateId) {
    const template = await db.promptTemplate.findUnique({
      where: { id: promptTemplateId },
    });
    if (template) prompt = template.prompt;
  }

  // Keep product faithful to reference image (applies to ALL modes, not just detailType)
  if (referenceImageUrl) {
    prompt = `${prompt}. CRITICAL: Keep the product and any person visually IDENTICAL to the reference image — same shape, same color, same materials, same details. Only change the background, scene, pose, framing, or camera angle. Do NOT substitute the product with a different one.`;
  }

  // Brand preset injection
  let brandPreset = null;
  if (brandPresetId) {
    brandPreset = await db.brandPreset.findUnique({
      where: { id: brandPresetId, userId },
    });
    if (brandPreset) {
      prompt = `${prompt}${brandStylePromptSuffix(brandPreset)}`;
    }
  }

  // Only Shopify still adds a prompt suffix. A saved Amazon/Etsy/TikTok value must not.
  // Pixel size comes from the selector. The Shopify spec card no longer forces 2048.
  const sized = resolveOutputSize(outputSize);
  const genWidth = sized.width;
  const genHeight = sized.height;
  const platformSpec = generationPlatformSpec(targetPlatform);
  if (platformSpec) {
    prompt = `${prompt}, ${platformSpec.promptSuffix}`;
  }

  // SDXL / fast models: simplify prompt to keyword format for better results
  if (actualEngine === "sdxl" || actualEngine === "playground") {
    prompt = prompt.replace(/[.,;!?]/g, " ").replace(/\s+/g, " ").split(" ").slice(0, 77).join(" ").trim();
  }

  const numOutputs = customNumOutputs ?? 2;

  const modelVersion = ENGINE_MODELS[actualEngine] || ENGINE_MODELS.flux;

  // The selected engine is used as-is. A missing Vega variant fails here and does not switch engines.
  let provider;
  try {
    provider = getProvider(engineType);
  } catch {
    const readable = vegaVariantUnavailableMessage(engineType);
    return NextResponse.json(
      readable
        ? { error: "engine_unavailable", message: readable }
        : { error: "engine_unavailable", message: `AI engine "${engineType}" is not available` },
      { status: 400 },
    );
  }

  const onAsyncPath = ASYNC_ENGINES.has(engineType) && actualEngine !== "flux";
  const imageCount = onAsyncPath
    ? 1
    : (typeof numOutputs === "number" && Number.isFinite(numOutputs) ? Math.ceil(numOutputs) : 2);
  const blockedSpend = await charge(imageCount, creditsForImages(engineType, outputSize, imageCount));
  if (blockedSpend) return blockedSpend;

  // Create task — record actual engine used (may differ from requested on fallback)
  const task = await db.task.create({
    data: {
      imageProjectId,
      productImageId,
      promptTemplateId: promptTemplateId ?? null,
      engineType: actualEngine,
      status: "PENDING",
    },
  });

  // Update project title + status
  await db.imageProject.update({
    where: { id: imageProjectId },
    data: { status: "GENERATING", title: projectTitle || undefined },
  });

  // Gemini-based providers — always async: create task, return taskId, let /api/tasks/[id] do the heavy lifting
  if (ASYNC_ENGINES.has(engineType) && actualEngine !== "flux") {
    // Store generation params on task so /api/tasks/[id] can pick them up
    const debit = debitSnapshot(hold);
    await db.task.update({
      where: { id: task.id },
      data: {
        status: "PENDING",
        // Prompt payload only. The debit handle is generationMeta, which the
        // task poll must not clear when it nulls errorMessage.
        errorMessage: JSON.stringify({
          engineType: actualEngine,
          prompt,
          sharedImageUrl,
          genWidth,
          genHeight,
        }),
        ...(debit ? { generationMeta: { creemDebit: debit } } : {}),
      },
    });

    await db.imageProject.update({
      where: { id: imageProjectId },
      data: { status: "GENERATING", title: projectTitle || undefined },
    });

    return NextResponse.json({
      taskId: task.id,
      status: "processing",
      poll: true,
      nextPollMs: 2000,
    });
  }

  if (actualEngine === "openai") {
    // ── OpenAI synchronous path ──
    try {
      const result = await provider.createPrediction({
        prompt,
        productImageUrl: sharedImageUrl,
        numOutputs,
      });

      const openaiUrl = (result as { openaiUrl?: string }).openaiUrl;
      const imageUrl = openaiUrl ?? "";

      // Upload to R2 so the image doesn't expire
      let finalUrl = imageUrl;
      let finalKey = imageUrl;
      let fileSize = 0;
      const mimeType = "image/png";
      if (hasS3Config() && imageUrl) {
        try {
          const imageBuf = await fetchImageBuffer(imageUrl);
          fileSize = imageBuf.length;
          const r2 = await uploadBuffer(imageBuf, "image/png", "generated/");
          finalUrl = r2.publicUrl;
          finalKey = r2.s3Key;
        } catch { /* keep provider URL as fallback */ }
      }

      const generatedImage = await db.generatedImage.create({
        data: {
          imageProjectId,
          productImageId,
          s3Key: finalKey,
          url: finalUrl,
          promptUsed: prompt,
          aiProvider: "openai",
          modelVersion: "gpt-image-2",
          fileSize,
          mimeType,
          width: 1024,
          height: 1024,
          status: "SUCCEEDED",
          completedAt: new Date(),
          generationMeta: withDebit({ sourceType: "main" }),
        },
      });

      producedCount += 1;
      await db.task.update({
        where: { id: task.id },
        data: { predictionId: result.predictionId, status: "SUCCEEDED", resultUrl: imageUrl, errorMessage: null },
      });

      // Check if all tasks for this project are done
      const pendingCount = await db.task.count({
        where: { imageProjectId, status: { in: ["PENDING", "PROCESSING"] } },
      });
      if (pendingCount === 0) {
        await db.imageProject.update({
          where: { id: imageProjectId },
          data: { status: "GENERATED", errorMessage: null },
        });
      }

      return NextResponse.json({
        taskId: task.id,
        status: "succeeded",
        generatedImageId: generatedImage.id,
        url: imageUrl,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      await db.task.update({
        where: { id: task.id },
        data: {
          status: "FAILED",
          errorMessage: message,
        },
      });
      await releaseGeneratingProject(imageProjectId, message);
      return fail(NextResponse.json(
        { error: "generation_failed", message },
        { status: 500 }
      ));
    }
  }

  // ── Bria path: product-preserving background swap ──
  // bria/generate-background takes image_url (product) + bg_prompt (background only).
  // It preserves the product automatically, so we must NOT pass referenceImageUrl,
  // modelVersion, width, or height — bria ignores them and they can confuse the API.
  // The prompt here is already a pure background description (see style-picker: bria
  // reuses promptFlux with the "keep the product identical" clause stripped).
  //
  // bria is a backup engine — it only fits the "swap background on a real product
  // photo" flow. Redirect to flux (the primary engine) when the request is outside
  // bria's lane, so the user still gets a result instead of an error:
  //   1. No product image (pure text-to-image) — bria needs image_url.
  //   2. White-bg / composite detailTypes (selling_points, material, size, craft,
  //      compare, multi_angle, color_variants, flatlay, brand_story, gift_accessory,
  //      detail) — these are clean studio composites, not background swaps. bria only
  //      fits the scene types: lifestyle / scene_atmosphere / in_use.
  if (actualEngine === "bria") {
    const briaUnsupportedDetail = !!detailType && !BRIA_SCENE_TYPES.has(detailType);
    if (!sharedImageUrl || briaUnsupportedDetail) {
      const reason = !sharedImageUrl ? "no product image" : `unsupported detailType "${detailType}"`;
      return fail(NextResponse.json({
        error: "engine_unavailable",
        message: `Bria cannot handle this request (${reason}). Image generation did not switch to another engine.`,
      }, { status: 400 }));
    }
  }

  if (actualEngine === "bria") {
    try {
      const generatedIds: string[] = [];

      for (let i = 0; i < numOutputs; i++) {
        // bria is highly seed-sensitive: a fixed seed + near-identical bg_prompt
        // (the `(variant N)` suffix barely distinguishes backgrounds) produces
        // near-duplicate outputs. The client never sends a seed, so without this
        // each variant would fall back to seed=42 and come out identical. Draw a
        // fresh random seed per variant instead.
        const variantSeed = Math.floor(Math.random() * 2_000_000_000);
        const prediction = await provider.createPrediction({
          prompt: `${prompt} ${i > 0 ? `(variant ${i + 1})` : ""}`,
          productImageUrl: sharedImageUrl,
          numOutputs: 1,
          seed: variantSeed,
        });

        await db.task.update({
          where: { id: task.id },
          data: { predictionId: prediction.predictionId, status: "PROCESSING" },
        });

        const placeholder = await db.generatedImage.create({
          data: {
            imageProjectId, productImageId,
            s3Key: "pending", url: "", promptUsed: prompt,
            aiProvider: "bria", status: "PROCESSING",
            webhookId: prediction.predictionId,
            generationMeta: withDebit({ sourceType: "main" }),
          },
        });

        // bria is async (Replicate) — poll until done.
        const imageResult = await pollPrediction(provider, prediction.predictionId);

        if (imageResult.status === "succeeded" && imageResult.outputs.length > 0) {
          const output = imageResult.outputs[0];
          await db.generatedImage.update({
            where: { id: placeholder.id },
            data: {
              url: output.url, s3Key: output.url,
              fileSize: output.fileSize ?? 0, mimeType: output.mimeType ?? "image/png",
              width: output.width ?? 1024, height: output.height ?? 1024,
              status: "SUCCEEDED", completedAt: new Date(), errorMessage: null,
            },
          });

          await postProcessImage(
            output.url,
            output.mimeType ?? "image/png",
            placeholder.id,
          );
          generatedIds.push(placeholder.id);
          producedCount += 1;
        } else {
          await db.generatedImage.update({
            where: { id: placeholder.id },
            data: { status: "FAILED", errorMessage: "No output from provider" },
          });
          generatedIds.push("");
        }
      }

      const succeeded = generatedIds.filter(Boolean);
      if (succeeded.length > 0) {
        const succeededImages = await db.generatedImage.findMany({
          where: { id: { in: succeeded } },
          select: { id: true, url: true },
        });
        const firstImg = succeededImages[0];
        const allUrls = succeededImages.map((img) => ({ id: img.id, url: img.url }));

        await db.task.update({
          where: { id: task.id },
          data: { status: "SUCCEEDED", resultUrl: firstImg?.url ?? "", errorMessage: null },
        });
        await db.imageProject.update({
          where: { id: imageProjectId },
          data: { status: "GENERATED", errorMessage: null },
        });

        return NextResponse.json({
          taskId: task.id, status: "succeeded",
          generatedImageId: firstImg?.id, url: firstImg?.url ?? "",
          urls: allUrls,
          count: succeeded.length,
        });
      }

      await db.task.update({
        where: { id: task.id },
        data: { status: "FAILED", errorMessage: "No output from provider" },
      });
      await releaseGeneratingProject(imageProjectId, "No output from provider");
      return fail(NextResponse.json(
        { error: "generation_failed", message: "No output from provider" },
        { status: 500 }
      ));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unknown error";
      await db.task.update({
        where: { id: task.id },
        data: { status: "FAILED", errorMessage: message },
      });
      await releaseGeneratingProject(imageProjectId, message);
      return fail(NextResponse.json(
        { error: "generation_failed", message },
        { status: 500 }
      ));
    }
  }

  // ── Flux (Replicate) path: loop for multi-output (single-prediction limit is 1) ──
  // Vega 1.5 Pro and Vega Lite use this path too. Their poll uses the pack budget.
  try {
    const generatedIds: string[] = [];
    const failureReasons: string[] = [];
    const longHeroWait = usesLongHeroWait(typeof actualEngine === "string" ? actualEngine : "");
    const heroDeadlineMs = heroWaitDeadline(requestStartedAt);

    for (let i = 0; i < numOutputs; i++) {
      const prediction = await provider.createPrediction({
        prompt: `${prompt} ${i > 0 ? `(variant ${i + 1})` : ""}`,
        productImageUrl: sharedImageUrl,
        referenceImageUrl,
        numOutputs: 1,
        width: genWidth,
        height: genHeight,
        modelVersion,
        seed,
      });

      await db.task.update({
        where: { id: task.id },
        data: { predictionId: prediction.predictionId, status: "PROCESSING" },
      });

      const placeholder = await db.generatedImage.create({
        data: {
          imageProjectId, productImageId,
          s3Key: "pending", url: "", promptUsed: prompt,
          aiProvider: actualEngine, status: "PROCESSING",
          webhookId: prediction.predictionId,
          generationMeta: withDebit({ sourceType: "main" }),
        },
      });

      // Synchronous providers return outputs immediately in createPrediction.
      // Async providers return processing and are polled. Vega waits out the
      // pack budget. A still-processing result is a timeout, not a missing image.
      let imageResult;
      if (prediction.outputs && prediction.outputs.length > 0) {
        imageResult = { status: prediction.status as "succeeded" | "failed", outputs: prediction.outputs, error: prediction.error };
      } else if (prediction.status === "failed") {
        imageResult = { status: "failed" as const, outputs: [], error: prediction.error };
      } else if (longHeroWait) {
        imageResult = await pollHeroPrediction(
          () => provider.getPrediction(prediction.predictionId),
          heroDeadlineMs,
          { settled: (result) => Boolean(heroStoredOutput(result, true)) },
        );
      } else {
        imageResult = await pollPrediction(provider, prediction.predictionId);
      }

      const output = heroStoredOutput(imageResult, longHeroWait);
      if (output) {
        await db.generatedImage.update({
          where: { id: placeholder.id },
          data: {
            url: output.url, s3Key: output.url,
            fileSize: output.fileSize ?? 0, mimeType: output.mimeType ?? "image/png",
            width: output.width ?? 1024, height: output.height ?? 1024,
            status: "SUCCEEDED", completedAt: new Date(), errorMessage: null,
          },
        });

        await postProcessImage(
          output.url,
          output.mimeType ?? "image/png",
          placeholder.id,
        );
        generatedIds.push(placeholder.id);
        producedCount += 1;
      } else {
        const reason = longHeroWait ? heroMissReason(imageResult) : "No output from provider";
        failureReasons.push(reason);
        await db.generatedImage.update({
          where: { id: placeholder.id },
          data: { status: "FAILED", errorMessage: reason },
        });
        generatedIds.push("");
      }
    }

    const succeeded = generatedIds.filter(Boolean);
    if (succeeded.length > 0) {
      const succeededImages = await db.generatedImage.findMany({
        where: { id: { in: succeeded } },
        select: { id: true, url: true },
      });
      const firstImg = succeededImages[0];
      const allUrls = succeededImages.map((img) => ({ id: img.id, url: img.url }));

      await db.task.update({
        where: { id: task.id },
        data: { status: "SUCCEEDED", resultUrl: firstImg?.url ?? "", errorMessage: null },
      });
      await db.imageProject.update({
        where: { id: imageProjectId },
        data: { status: "GENERATED", errorMessage: null },
      });

      return NextResponse.json({
        taskId: task.id, status: "succeeded",
        generatedImageId: firstImg?.id, url: firstImg?.url ?? "",
        urls: allUrls,
        count: succeeded.length,
      });
    }

    // All generations failed — do not leave the project in GENERATING.
    const message = failureReasons.find((reason) => reason.trim()) || "No output from provider";
    await db.task.update({
      where: { id: task.id },
      data: { status: "FAILED", errorMessage: message },
    });
    await releaseGeneratingProject(imageProjectId, message);
    return fail(NextResponse.json(
      { error: "generation_failed", message },
      { status: 500 }
    ));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    await db.task.update({
      where: { id: task.id },
      data: { status: "FAILED", errorMessage: message },
    });
    await releaseGeneratingProject(imageProjectId, message);
    return fail(NextResponse.json(
      { error: "generation_failed", message },
      { status: 500 }
    ));
  }
}
