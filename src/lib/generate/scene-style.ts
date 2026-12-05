import { STYLE_PROMPTS, type StylePrompt } from "@/lib/ai/style-prompts";

/**
 * Scene shots (使用场景 / 场景氛围 / 使用中) take their setting from the
 * left-side style. Style lock is a different switch: it keeps the same
 * product and person across the pack, and it is the only time `baseStyle`
 * is sent. The selected style still has to win when that lock is off.
 */
const SCENE_SHOTS = new Set(["lifestyle", "scene_atmosphere", "in_use"]);

const SCENE_ROLES: Record<string, string> = {
  lifestyle:
    "Shot role is usage context only: place or use the product in the selected style's setting, with a camera height and placement distinct from an atmosphere hero",
  scene_atmosphere:
    "Shot role is emotional space only: the product is a lone hero in the selected style's setting, with generous negative space and a camera position distinct from the usage shot",
  in_use:
    "Shot role is in use only: the product is being used or worn in the selected style's setting",
};

/**
 * Environment, lighting, and mood for each left-side style.
 * These replace the shot template's lighting and the category surface hint.
 * They do not add a room, a rim light, or props the style itself does not ask for.
 */
const SCENE_SETTINGS: Record<string, string> = {
  white: "a seamless pure white background with even soft studio light and a quiet ground shadow, no props",
  scene: "a bright lived-in interior or another fitting real environment, with natural window daylight and warm-neutral tones",
  in_use: "a relaxed real setting with soft daylight while one person uses the product in a way that fits the item",
  angles: "even studio light on a seamless white background, one alternate clear angle in a single frame",
  marble: "a refined stone or dark wood-grain surface with one soft directional light and desaturated warm-neutral tones",
  natural:
    "a golden-hour outdoor setting with warm sunlight, soft long shadows, and natural materials such as stone, timber, earth, or foliage",
  cosy: "a warm home interior with sheer-curtain window light and linen, wood, and ceramic material tones",
  dark_moody: "a deep charcoal or near-black field with one dramatic key light and controlled sculptural shadows",
  cyberpunk: "a wet dark reflective surface with cyan and magenta neon ambient rim light that does not recolor the product",
  canvas: "a canvas or watercolor-paper surface with soft abstract pigment washes and soft window light, the product unchanged",
  kawaii: "a soft pastel field with diffused light and a restrained cute mood, the product unchanged and not cartoonized",
  infographic: "a clean white or light ground with even light and empty space left for a later text overlay, with no drawn lettering",
};

function normalize(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function styleVariants(style: StylePrompt): string[] {
  const briaEn = style.promptFlux.replace(/Keep the product identical to the reference image,?\s*/i, "");
  const briaZh = style.promptFluxZh.replace(/保持产品与参考图完全一致[，,]?\s*/g, "");
  return [style.prompt, style.promptZh, style.promptFlux, style.promptFluxZh, briaEn, briaZh];
}

export function isSceneShot(detailKey: string): boolean {
  return SCENE_SHOTS.has(detailKey);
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

export function sceneStyleHint(style: StylePrompt): string {
  const setting = SCENE_SETTINGS[style.key] ?? style.promptFlux;
  return `Selected style controls the environment, lighting, and mood (${style.zh}): ${setting}. Keep this shot in that setting. Do not switch the setting to the shot template's lighting or the category's default materials`;
}

export function sceneStyleStaticFragments(): string[] {
  return [
    ...Object.values(SCENE_ROLES),
    ...STYLE_PROMPTS.map((style) => sceneStyleHint(style)),
  ];
}
