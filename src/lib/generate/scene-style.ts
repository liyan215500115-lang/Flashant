import { STYLE_PROMPTS, type StylePrompt } from "@/lib/ai/style-prompts";

/**
 * Scene roles (使用场景 / 场景氛围 / 使用中). Person and portrait logic stay on this set.
 * The selected style's background still applies to the rest of the pack.
 * Style lock keeps the same product and the same person. It does not copy one still life.
 */
export const SCENE_SHOT_KEYS = ["lifestyle", "scene_atmosphere", "in_use"] as const;

/**
 * Every image in one detail pack follows the left-side style when one is selected.
 * Shot role stays on the key. Only the setting is shared.
 */
export const PACK_STYLE_SHOT_KEYS = [
  "lifestyle",
  "scene_atmosphere",
  "in_use",
  "detail",
  "multi_angle",
  "flatlay",
  "compare",
  "selling_points",
  "material",
  "size",
  "craft",
  "color_variants",
  "brand_story",
  "gift_accessory",
] as const;

const SCENE_ROLES: Record<string, string> = {
  lifestyle:
    "Shot role is usage context only: a wider use environment than in-use, with wider framing and a camera height distinct from in-use and from atmosphere. The background, tabletop, lighting, and color tone stay the same as the rest of this pack",
  scene_atmosphere:
    "Shot role is atmosphere only: spatial mood first — the product alone is the main subject in the selected style's setting, with a camera position obviously different from in-use and lifestyle. The background, tabletop, lighting, and color tone stay the same as the rest of this pack",
  in_use:
    "Shot role is in use only: the product is being used, medium-close, person required when usage needs a person. Framing differs from the wider lifestyle shot and from the atmosphere hero. The background, tabletop, lighting, and color tone stay the same as the rest of this pack",
};

const PACK_ROLES: Record<string, string> = {
  detail:
    "Shot role is material close-up only: an extreme close-up of this product's material and structure, much tighter than the scene shots. Not an overhead flat lay, not a split comparison, and not a wide environment",
  multi_angle:
    "Shot role is one alternate camera angle in a single frame. Do not collage multiple views, panels, or grids. Not an overhead flat lay and not a split comparison",
  flatlay:
    "Shot role is overhead flat lay only: the camera is directly above the product on the shared surface. Not a three-quarter hero and not a split comparison",
  compare:
    "Shot role is one left/right comparison frame. Both halves share one background. The contrast is camera angle or finish. Not a single hero plate and not a collage of many angles",
  selling_points:
    "Shot role is the selling-point hero plate, with empty space for a later real-font overlay. Not a flat lay, not a material macro, and not a split comparison",
  material:
    "Shot role is a material macro plate with empty space for a later overlay. Not a wide scene and not a split comparison",
  size:
    "Shot role is a size reference with a real scale object and empty space for a later overlay. Not a lifestyle scene",
  craft:
    "Shot role is a workmanship still life with empty space for a later overlay. Not a flat lay and not a split comparison",
  color_variants:
    "Shot role is merchandising displays of this one SKU. Not a scene story and not a collage of unrelated products",
  brand_story:
    "Shot role is unboxing of this product body only. Not a flat lay and not a split comparison",
  gift_accessory:
    "Shot role is a clean inventory of only the real accessories. Not a lifestyle scene",
};

/**
 * Environment, lighting, and mood for each left-side style.
 * These replace the shot template's lighting and the category surface hint.
 * They do not add a room, a rim light, or props the style itself does not ask for.
 */
const SCENE_SETTINGS: Record<string, string> = {
  white: "one seamless pure white background shared by every image in this pack, with even soft studio light and a quiet ground shadow, no props, no wood floor, no beige tabletop, and no gray sweep",
  scene: "one bright lived-in interior shared by every image in this pack, with natural window daylight and warm-neutral tones",
  in_use: "one relaxed real setting shared by every image in this pack, with the same soft daylight, while this shot shows the product in use",
  angles: "even studio light on one seamless white background shared by every image in this pack, one alternate clear angle in a single frame",
  marble: "one refined stone or dark wood-grain surface shared by every image in this pack, with the same soft directional light and the same desaturated warm-neutral tones",
  natural:
    "one golden-hour outdoor place shared by every image in this pack, with warm sunlight, soft long shadows, and the same natural materials such as stone, timber, earth, or foliage",
  cosy: "one warm home interior shared by every image in this pack, with the same sheer-curtain window light and the same linen, wood, and ceramic material tones",
  dark_moody: "one deep charcoal or near-black field shared by every image in this pack, with the same dramatic key light and the same controlled sculptural shadows",
  cyberpunk: "one wet dark reflective surface shared by every image in this pack, with the same cyan and magenta neon ambient rim light that does not recolor the product",
  canvas: "one canvas or watercolor-paper surface shared by every image in this pack, with the same soft abstract pigment washes and the same soft window light, the product unchanged",
  kawaii: "one soft pastel field shared by every image in this pack, with the same diffused light and a restrained cute mood, the product unchanged and not cartoonized",
  infographic: "one clean white or light ground shared by every image in this pack, with even light and empty space left for a later text overlay, with no drawn lettering",
};

/** Real-font overlay layout for 核心卖点. The image model does not draw this type. */
export const SELLING_POINTS_LAYOUT =
  "Leave empty space at the top left for a small series name, room for a two-line title, one line under the title, and room toward the bottom for three short selling points. Put that type in empty space. Do not paint a bottom bar or a caption panel. Do not draw the type. Do not fall back to a single line under the product.";

/** Compare stays one backdrop. The difference is angle or finish. */
export const COMPARE_SAME_GROUND =
  "Both halves use that same ground. The contrast is camera angle or finish, not one white side and one styled side.";

/** Used when a style reference image is actually attached to the pack. */
export const STYLE_REFERENCE_SETTING =
  "Style reference: follow the provided reference image's background, tabletop, lighting, and color tone for every image in this pack. Do not copy that image's framing into a shot whose role is different.";

function normalize(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function styleVariants(style: StylePrompt): string[] {
  const briaEn = style.promptFlux.replace(/Keep the product identical to the reference image,?\s*/i, "");
  const briaZh = style.promptFluxZh.replace(/保持产品与参考图完全一致[，,]?\s*/g, "");
  return [style.prompt, style.promptZh, style.promptFlux, style.promptFluxZh, briaEn, briaZh];
}

/** The three scene roles. Person and portrait routing stay on this set. */
export function allowSceneStyleLighting(detailKey: string): boolean {
  return (SCENE_SHOT_KEYS as readonly string[]).includes(detailKey);
}

export function isSceneShot(detailKey: string): boolean {
  return allowSceneStyleLighting(detailKey);
}

/** Background, tabletop, lighting, and color tone follow the selected style. */
export function packShotFollowsSelectedStyle(detailKey: string): boolean {
  return (PACK_STYLE_SHOT_KEYS as readonly string[]).includes(detailKey);
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Remove a full left-style paragraph so it is not pasted into a non-scene shot or stacked twice. */
export function stripStyleEssays(text: string): string {
  let next = text;
  const variants: string[] = [];
  for (const style of STYLE_PROMPTS) variants.push(...styleVariants(style));
  variants.sort((a, b) => b.length - a.length);
  for (const variant of variants) {
    const trimmed = variant.trim();
    if (trimmed.length < 48) continue;
    const pattern = trimmed.split(/\s+/).map(escapeRegExp).join("\\s+");
    next = next.replace(new RegExp(pattern, "g"), " ");
  }
  return next.replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim();
}

export function styleByKey(key: string | null | undefined): StylePrompt | null {
  const trimmed = key?.trim();
  if (!trimmed) return null;
  return STYLE_PROMPTS.find((style) => style.key === trimmed) ?? null;
}

/** The left prompt is already one style's full scene description. */
export function matchSelectedStyle(text: string | null | undefined): StylePrompt | null {
  const haystack = normalize(text ?? "");
  if (haystack.length < 48) return null;
  let best: { style: StylePrompt; length: number } | null = null;
  for (const style of STYLE_PROMPTS) {
    for (const variant of styleVariants(style)) {
      const needle = normalize(variant);
      if (needle.length < 48 || !haystack.includes(needle)) continue;
      if (!best || needle.length > best.length) best = { style, length: needle.length };
    }
  }
  return best?.style ?? null;
}

export function resolveSelectedStyle(input: {
  sceneStyleKey?: string | null;
  texts?: Array<string | null | undefined>;
}): StylePrompt | null {
  const byKey = styleByKey(input.sceneStyleKey);
  if (byKey) return byKey;
  for (const text of input.texts ?? []) {
    const matched = matchSelectedStyle(text);
    if (matched) return matched;
  }
  return null;
}

export function sceneShotRole(detailKey: string): string {
  return SCENE_ROLES[detailKey] ?? "Shot role stays with this scene type, inside the selected style's setting";
}

export function packShotRole(detailKey: string): string {
  return SCENE_ROLES[detailKey]
    ?? PACK_ROLES[detailKey]
    ?? "Shot role stays with this image type, inside the pack's shared setting";
}

export function sceneStyleHint(style: StylePrompt): string {
  const setting = SCENE_SETTINGS[style.key] ?? style.promptFlux;
  return `Selected style controls the background, tabletop, lighting, and color tone for every image in this pack (${style.zh}): ${setting}. Keep this shot in that same setting. Do not switch to a different room, street, tabletop, or backdrop. Do not switch the setting to the shot template's lighting or the category's default materials`;
}

export function sceneStyleStaticFragments(): string[] {
  return [
    ...Object.values(SCENE_ROLES),
    ...Object.values(PACK_ROLES),
    ...STYLE_PROMPTS.map((style) => sceneStyleHint(style)),
    SELLING_POINTS_LAYOUT,
    COMPARE_SAME_GROUND,
    STYLE_REFERENCE_SETTING,
  ];
}
