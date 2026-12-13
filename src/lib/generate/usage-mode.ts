import { isStyleBoilerplateCaption } from "@/lib/generate/info-shots";
import { stripStyleEssays } from "@/lib/generate/scene-style";

/**
 * How an in-use shot must show the product.
 * Keyword lists recognize SKUs. They are not copied into generation prompts.
 */
export type UsageMode =
  | "wear_on_ears"
  | "hold_in_hand"
  | "ambient_play"
  | "wear_on_body"
  | "wear_on_feet"
  | "wear_accessory"
  | "apply_on_skin"
  | "consume_serve"
  | "hold_or_place_use"
  | "generic_interact";

export type UsageCategory = "beauty" | "fashion" | "electronics" | "food" | "home" | "general";

const EAR_TERMS = [
  "earbud", "earbuds", "earphone", "earphones", "headphone", "headphones", "headset",
  "airpods", "耳机", "耳塞", "入耳", "头戴耳机", "蓝牙耳机", "耳麦", "TWS",
];

/** Short names that mean wearable audio only when the text is not a speaker. */
const LOOSE_AUDIO_TERMS = ["buds", "真无线"];

const HAND_TERMS = [
  "phone", "smartphone", "tablet", "ipad", "kindle", "remote", "game controller", "controller",
  "handheld camera", "手机", "平板", "遥控器", "手柄", "微单", "卡片机", "相机",
];

const SPEAKER_TERMS = [
  "bluetooth speaker", "smart speaker", "soundbar", "speaker", "音箱", "音响", "智能音箱",
];

const FEET_TERMS = [
  "shoes", "shoe", "sneakers", "sneaker", "slippers", "slipper", "sandals", "sandal", "boots", "boot",
  "鞋", "拖鞋", "凉鞋", "靴",
];

const BODY_TERMS = [
  "dress", "shirt", "coat", "jacket", "pants", "裙", "衣", "裤", "外套", "卫衣",
];

const ACCESSORY_TERMS = [
  "handbag", "backpack", "bag", "hat", "glasses", "watch", "jewelry", "scarf",
  "earring", "earrings", "necklace", "bracelet", "bangle", "brooch", "pendant",
  "包", "帽", "眼镜", "手表", "腕表", "表", "首饰", "丝巾",
  "耳环", "耳钉", "耳坠", "耳饰", "项链", "手链", "手镯", "戒指", "吊坠",
];

const SKIN_TERMS = [
  "cream", "serum", "lipstick", "mascara", "skincare", "makeup", "面霜", "精华", "口红", "护肤", "彩妆",
];

const FOOD_TERMS = [
  "snack", "drink", "coffee", "tea", "wine", "sauce", "零食", "饮料", "咖啡", "茶", "酒",
];

const HELD_HOME_TERMS = ["cup", "mug", "bottle", "杯", "瓶"];

export const USAGE_APPLY_ON_SKIN_EN =
  "Usage (required): one real person is actively applying or using this beauty product on skin (face, lips, or hands as fits the SKU). Show the product in the act of use — cream, serum, or color being applied — not a sealed bottle standing alone. Person required.";

export const USAGE_APPLY_ON_SKIN_ZH =
  "用法（必选）：一位真人正在把这件美妆护肤用在皮肤上（按 SKU：脸、唇或手）。要看见「在涂、在用」，不要只摆密封瓶。必须有人。";

export const USAGE_WEAR_ON_BODY_EN =
  "Usage (required): the garment is worn on a real person's body — not folded, not on a hanger as the hero. Show natural wear: fabric drape and fit readable. Person required.";

export const USAGE_WEAR_ON_BODY_ZH =
  "用法（必选）：衣服穿在真人身上——不要折叠平铺当主画面，不要衣架主视觉。要看出穿上后的垂坠与合身。必须有人。";

export const USAGE_WEAR_ON_FEET_EN =
  "Usage (required): the footwear is worn on real feet, standing or mid-step. Do not show empty shoes alone as \"in use\". Person (at least feet + lower legs) required.";

export const USAGE_WEAR_ON_FEET_ZH =
  "用法（必选）：鞋穿在真人脚上，站立或行走瞬间。不要把空鞋静物当成「使用中」。至少要看见脚与小腿。";

export const USAGE_WEAR_ACCESSORY_EN =
  "Usage (required): the accessory is worn or carried the normal way (bag on shoulder/in hand, glasses on face, watch on wrist, jewelry on body). Not a tabletop still life of unworn accessories. Person required.";

export const USAGE_WEAR_ACCESSORY_ZH =
  "用法（必选）：配饰按常理戴上或带着（包背着/提着、眼镜戴上、表在腕上、首饰在身上）。不要未佩戴的桌面静物。必须有人。";

export const USAGE_WEAR_ON_EARS_EN =
  "Usage (required): wearable audio — earbuds or headphones must be worn on a real person's ears. If the reference shows only a charging case, still show the earbuds seated in the ears (case may be secondary or absent). Do not deliver an open/warped case still life as \"in use\". Person required.";

export const USAGE_WEAR_ON_EARS_ZH =
  "用法（必选）：可穿戴音频——耳塞或耳机必须戴在真人耳朵上。即使参考图只有充电盒，使用中仍要让耳塞戴在耳上（盒可次要或不出镜）。禁止用半开、变形的盒子静物冒充「使用中」。必须有人。";

/** D.1 lock line. A closed charging case is still a packaging still life. */
export const LONE_PACKAGING_STILL_LIFE_BAN =
  "Do not deliver a lone still-life of packaging.";

/**
 * Hard negative. Not in the 2026-12-06 lock. The lock bans an open/warped case,
 * which a closed case-only frame can satisfy.
 */
export const WEAR_ON_EARS_CASE_ONLY_BAN =
  "Negative: charging case as the only subject; earbuds left inside the case; no person; no earbuds on ears; an open, closed, or half-open case still life presented as in use.";

/** Verbatim from FIDELITY_EN. Repeated after the close-the-case sentence so that sentence cannot be the last word. */
export const USAGE_STATE_MAY_CHANGE =
  "You may show a different usage state required by the shot (worn, held, applied, or in use — not only packaging or a case).";

/** Verbatim from PRODUCT_PERSON_FIDELITY. */
export const USAGE_STATE_LOCK_ALLOWS_CHANGE =
  "Camera angle and usage state may change when the shot role requires it (worn, held, applied, poured).";

export function wearOnEarsClosingConstraint(): string {
  return [
    USAGE_WEAR_ON_EARS_EN,
    LONE_PACKAGING_STILL_LIFE_BAN,
    WEAR_ON_EARS_CASE_ONLY_BAN,
    USAGE_STATE_MAY_CHANGE,
    USAGE_STATE_LOCK_ALLOWS_CHANGE,
  ].join(" ");
}

export const USAGE_HOLD_IN_HAND_EN =
  "Usage (required): a handheld device is held in a real person's hand and actively used (looking at screen, tapping, photographing, or operating). Not a desk still life. Person required. Do NOT place this item on ears.";

export const USAGE_HOLD_IN_HAND_ZH =
  "用法（必选）：手持设备拿在真人手里并正在使用（看屏、点按、拍摄或操作）。不要桌面静物。必须有人。禁止戴到耳朵上。";

export const USAGE_AMBIENT_PLAY_EN =
  "Usage (required): the speaker is placed in a real room as if playing — cable-free presence, living context. A person is optional; do not force earbuds-on-ears rules. Product must read as in-environment use, not a floating packshot.";

export const USAGE_AMBIENT_PLAY_ZH =
  "用法（必选）：音箱放在真实房间里呈播放/使用状态。人可选；不要套用戴耳规则。产品须读得出环境中的使用，不是悬空白底静物。";

export const USAGE_ELECTRONICS_OTHER_EN =
  "Usage (required): show the device being operated or handled in a way that fits this SKU (hands adjusting, placing, or using it). Person when the action needs hands. Never default to wearing on ears unless the SKU is wearable audio.";

export const USAGE_ELECTRONICS_OTHER_ZH =
  "用法（必选）：按本 SKU 常理操作或拿取（手在调、放或使用）。需要手的动作就要有人。除非 SKU 是可穿戴音频，否则禁止默认戴耳。";

export const USAGE_CONSUME_SERVE_EN =
  "Usage (required): food or drink being served, poured, held, or enjoyed — a real hand or mouth interaction. Do not \"wear\" food. Do not leave the sealed pack untouched as the only action.";

export const USAGE_CONSUME_SERVE_ZH =
  "用法（必选）：食品饮料正在盛装、倒出、端着或享用——要有真实的手或口部互动。不要「佩戴」食物。不要只摆未开封包装当使用中。";

export const USAGE_HOLD_OR_PLACE_EN =
  "Usage (required): cups, bottles, candles, lamps, or home goods are held, set down in active use, or clearly mid-use in a home context. Do not force wearing on the body. Hands appear when the object is being held.";

export const USAGE_HOLD_OR_PLACE_ZH =
  "用法（必选）：杯、瓶、蜡烛、灯或家居用品正被拿着、放置在使用位置，或处于明确的使用中语境。不要强行穿戴。手持时要出现手。";

export const USAGE_GENERIC_INTERACT_EN =
  "Usage (required): one real person interacts with the product in a way that fits ordinary real life for this item. Infer gently from the product shape; do NOT default to earbuds-on-ears or fashion-on-body unless the product clearly is that. Person required.";

export const USAGE_GENERIC_INTERACT_ZH =
  "用法（必选）：一位真人按常理与产品互动。可从外形温和推断用法；除非商品明显是耳机或服装，否则不得默认戴耳或穿戴服装。必须有人。";

/** Wider than in-use. Same wearer, different place. Not a charging-case still life. */
export const LIFESTYLE_WEAR_ON_EARS_EN =
  "Usage scene (required): a real person wears these earbuds or headphones on their ears in a wider everyday place that is not the in-use close-up and not the atmosphere hero — for example a street, or a quiet cafe. Show them enjoying the sound in the earbuds. Do not deliver a charging-case still life, and do not copy the in-use frame. Person required.";

/** Feet-only frames still have to be one wearer. */
export const LIFESTYLE_WEAR_ON_FEET_EN =
  "Usage scene (required): the footwear is worn on a real person's feet in a wider setting than the in-use shot. Show the same feet, the same skin tone, and the same pants or cuffs. Do not switch to another person, and do not show empty shoes alone. Person (at least feet and lower legs) required. Framing stays wider and different from in-use and from the atmosphere hero.";

export const LIFESTYLE_WEAR_ON_BODY_EN =
  "Usage scene (required): the garment is worn by a real person in a wider setting than the in-use shot. Keep the same person. Do not show the garment folded or on a hanger as the only subject. Framing stays different from in-use and from the atmosphere hero.";

export const LIFESTYLE_WEAR_ACCESSORY_EN =
  "Usage scene (required): the accessory is worn or carried by a real person in a wider setting than the in-use shot. Keep the same person. Do not show an unworn tabletop still life as the only subject. Framing stays different from in-use and from the atmosphere hero.";

const LIFESTYLE_PERSON_MODES = new Set<UsageMode>([
  "wear_on_ears",
  "wear_on_feet",
  "wear_on_body",
  "wear_accessory",
]);

/** Display/use scenes for worn products show a person. Atmosphere and still lifes do not. */
export function lifestyleShowsPerson(mode: UsageMode): boolean {
  return LIFESTYLE_PERSON_MODES.has(mode);
}

export function lifestyleUsageInsert(mode: UsageMode): string {
  switch (mode) {
    case "wear_on_ears":
      return LIFESTYLE_WEAR_ON_EARS_EN;
    case "wear_on_feet":
      return LIFESTYLE_WEAR_ON_FEET_EN;
    case "wear_on_body":
      return LIFESTYLE_WEAR_ON_BODY_EN;
    case "wear_accessory":
      return LIFESTYLE_WEAR_ACCESSORY_EN;
    default:
      return "";
  }
}

export function usageInsertFragments(): string[] {
  return [
    USAGE_APPLY_ON_SKIN_EN,
    USAGE_APPLY_ON_SKIN_ZH,
    USAGE_WEAR_ON_BODY_EN,
    USAGE_WEAR_ON_BODY_ZH,
    USAGE_WEAR_ON_FEET_EN,
    USAGE_WEAR_ON_FEET_ZH,
    USAGE_WEAR_ACCESSORY_EN,
    USAGE_WEAR_ACCESSORY_ZH,
    USAGE_WEAR_ON_EARS_EN,
    USAGE_WEAR_ON_EARS_ZH,
    LONE_PACKAGING_STILL_LIFE_BAN,
    WEAR_ON_EARS_CASE_ONLY_BAN,
    USAGE_STATE_MAY_CHANGE,
    USAGE_STATE_LOCK_ALLOWS_CHANGE,
    USAGE_HOLD_IN_HAND_EN,
    USAGE_HOLD_IN_HAND_ZH,
    USAGE_AMBIENT_PLAY_EN,
    USAGE_AMBIENT_PLAY_ZH,
    USAGE_ELECTRONICS_OTHER_EN,
    USAGE_ELECTRONICS_OTHER_ZH,
    USAGE_CONSUME_SERVE_EN,
    USAGE_CONSUME_SERVE_ZH,
    USAGE_HOLD_OR_PLACE_EN,
    USAGE_HOLD_OR_PLACE_ZH,
    USAGE_GENERIC_INTERACT_EN,
    USAGE_GENERIC_INTERACT_ZH,
    LIFESTYLE_WEAR_ON_EARS_EN,
    LIFESTYLE_WEAR_ON_FEET_EN,
    LIFESTYLE_WEAR_ON_BODY_EN,
    LIFESTYLE_WEAR_ACCESSORY_EN,
  ];
}

export function normalizeUsageCategory(category: string | null | undefined): UsageCategory {
  const key = category?.trim().toLowerCase() ?? "";
  if (key === "beauty" || key === "fashion" || key === "electronics" || key === "food" || key === "home") {
    return key;
  }
  return "general";
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function hasUsageTerm(text: string, term: string): boolean {
  if (!term) return false;
  if (/[\u4e00-\u9fff]/.test(term)) {
    if (term === "包") return /(?<!装)包(?!装)/.test(text);
    if (term === "表") return /手表|腕表/.test(text);
    if (term === "茶") return /茶(?!几)/.test(text);
    if (term === "衣") return /衣/.test(text);
    return text.includes(term);
  }
  const escaped = escapeRegExp(term.toLowerCase());
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$)`, "i").test(text);
}

function hasAny(text: string, terms: readonly string[]): boolean {
  return terms.some((term) => hasUsageTerm(text, term));
}

/** Electronics-only. "Buds" and 真无线 name earbuds. A speaker that uses those words stays a speaker. */
function hasLooseWearableAudio(text: string): boolean {
  return hasAny(text, LOOSE_AUDIO_TERMS) && !hasAny(text, SPEAKER_TERMS);
}

const CASE_STILL_LIFE = /charging case|充电盒|收纳盒|耳机盒|充电仓/i;
const WEAR_ACTION = /(?:^|[^a-z])(?:ears?|worn|wearing|person|people)(?:[^a-z]|$)|戴|真人|耳朵|耳上/i;

/**
 * Drop inherited "keep the product identical, only change the setting" lines
 * and case-only still-life sentences. They cancel buds-on-ears.
 * A note that already says the buds are worn stays.
 */
export function stripInUseWearOnEarsBlockers(note: string): string {
  const parts = stripStyleEssays(note).split(/\n+|(?<=[.。！？!?])\s*/);
  const kept: string[] = [];
  for (const part of parts) {
    let next = part;
    next = next.replace(/keep the product identical[^.\n。]*/gi, " ");
    next = next.replace(/you may change only the (?:setting|environment|background|surroundings|light|lighting|camera|composition)[^.\n。]*/gi, " ");
    next = next.replace(/only change the (?:setting|environment|background|surroundings|surface)[^.\n。]*/gi, " ");
    next = next.replace(/only place it (?:on|in)[^.\n。]*/gi, " ");
    next = next.replace(/same shape,\s*color,\s*material[^.\n。]*/gi, " ");
    next = next.replace(/markings unchanged[^.\n。]*/gi, " ");
    next = next.replace(/保持产品[^。\n]*完全一致[^。\n]*/g, " ");
    next = next.replace(/仅(?:换成|调整环境|更换环境|改变环境)[^。\n]*/g, " ");
    next = next.replace(/产品本身完全实拍不变[^。\n]*/g, " ");
    next = next.replace(/形状、颜色、材质[^。\n]*不变/g, " ");
    next = next.replace(/\s+/g, " ").trim();
    if (!next) continue;
    if (CASE_STILL_LIFE.test(next) && !WEAR_ACTION.test(next)) continue;
    kept.push(next);
  }
  return kept.join(" ").replace(/\s{2,}/g, " ").trim();
}

function skuCorpus(parts: Array<string | null | undefined>): string {
  return parts
    .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
    .map((part) => stripStyleEssays(part))
    .filter((part) => part && !isStyleBoilerplateCaption(part))
    .join("\n");
}

/**
 * Category common sense wins over a cross-category dictionary hit.
 * A bottled serum under beauty stays apply_on_skin. Bottle does not switch it.
 * Empty and general do not default to ears or clothing.
 */
export function classifyUsageMode(input: {
  category?: string | null;
  texts?: Array<string | null | undefined>;
}): UsageMode {
  const category = normalizeUsageCategory(input.category);
  const text = skuCorpus(input.texts ?? []);

  if (category === "beauty") return "apply_on_skin";
  if (category === "food") return "consume_serve";
  if (category === "home") return "hold_or_place_use";

  if (category === "fashion") {
    if (hasAny(text, FEET_TERMS)) return "wear_on_feet";
    if (hasAny(text, ACCESSORY_TERMS) && !hasAny(text, BODY_TERMS)) return "wear_accessory";
    return "wear_on_body";
  }

  if (category === "electronics") {
    if (hasAny(text, EAR_TERMS)) return "wear_on_ears";
    if (hasAny(text, SPEAKER_TERMS) && !hasAny(text, HAND_TERMS)) return "ambient_play";
    if (hasAny(text, HAND_TERMS)) return "hold_in_hand";
    if (hasAny(text, SPEAKER_TERMS)) return "ambient_play";
    if (hasLooseWearableAudio(text)) return "wear_on_ears";
    return "generic_interact";
  }

  if (hasAny(text, EAR_TERMS)) return "wear_on_ears";
  if (hasAny(text, FEET_TERMS)) return "wear_on_feet";
  if (hasAny(text, BODY_TERMS)) return "wear_on_body";
  if (hasAny(text, ACCESSORY_TERMS)) return "wear_accessory";
  if (hasAny(text, SPEAKER_TERMS) && !hasAny(text, HAND_TERMS)) return "ambient_play";
  if (hasAny(text, HAND_TERMS)) return "hold_in_hand";
  if (hasAny(text, SKIN_TERMS)) return "apply_on_skin";
  if (hasAny(text, FOOD_TERMS)) return "consume_serve";
  return "generic_interact";
}

export function usageRequiresPerson(mode: UsageMode, text = ""): boolean {
  if (mode === "ambient_play") return false;
  if (mode === "hold_or_place_use") return hasAny(text, HELD_HOME_TERMS);
  return true;
}

export function usageInsert(
  mode: UsageMode,
  category: string | null | undefined,
  lang: "en" | "zh" = "en",
): string {
  const zh = lang === "zh";
  const cat = normalizeUsageCategory(category);
  if (cat === "electronics") {
    if (mode === "wear_on_ears") return zh ? USAGE_WEAR_ON_EARS_ZH : USAGE_WEAR_ON_EARS_EN;
    if (mode === "hold_in_hand") return zh ? USAGE_HOLD_IN_HAND_ZH : USAGE_HOLD_IN_HAND_EN;
    if (mode === "ambient_play") return zh ? USAGE_AMBIENT_PLAY_ZH : USAGE_AMBIENT_PLAY_EN;
    return zh ? USAGE_ELECTRONICS_OTHER_ZH : USAGE_ELECTRONICS_OTHER_EN;
  }
  switch (mode) {
    case "apply_on_skin":
      return zh ? USAGE_APPLY_ON_SKIN_ZH : USAGE_APPLY_ON_SKIN_EN;
    case "wear_on_body":
      return zh ? USAGE_WEAR_ON_BODY_ZH : USAGE_WEAR_ON_BODY_EN;
    case "wear_on_feet":
      return zh ? USAGE_WEAR_ON_FEET_ZH : USAGE_WEAR_ON_FEET_EN;
    case "wear_accessory":
      return zh ? USAGE_WEAR_ACCESSORY_ZH : USAGE_WEAR_ACCESSORY_EN;
    case "wear_on_ears":
      return zh ? USAGE_WEAR_ON_EARS_ZH : USAGE_WEAR_ON_EARS_EN;
    case "hold_in_hand":
      return zh ? USAGE_HOLD_IN_HAND_ZH : USAGE_HOLD_IN_HAND_EN;
    case "ambient_play":
      return zh ? USAGE_AMBIENT_PLAY_ZH : USAGE_AMBIENT_PLAY_EN;
    case "consume_serve":
      return zh ? USAGE_CONSUME_SERVE_ZH : USAGE_CONSUME_SERVE_EN;
    case "hold_or_place_use":
      return zh ? USAGE_HOLD_OR_PLACE_ZH : USAGE_HOLD_OR_PLACE_EN;
    default:
      return zh ? USAGE_GENERIC_INTERACT_ZH : USAGE_GENERIC_INTERACT_EN;
  }
}
