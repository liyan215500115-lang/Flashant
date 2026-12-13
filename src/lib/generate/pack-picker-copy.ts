export type PackCopyLocale = "zh" | "en";

export type PackPickerCategory = "beauty" | "fashion" | "electronics" | "food" | "home" | "general";

export function packPickerCategory(category: string | null | undefined): PackPickerCategory {
  if (
    category === "beauty"
    || category === "fashion"
    || category === "electronics"
    || category === "food"
    || category === "home"
  ) {
    return category;
  }
  return "general";
}

export function packCopyLocale(locale: string | null | undefined): PackCopyLocale {
  return locale?.toLowerCase().startsWith("zh") ? "zh" : "en";
}

const SCENE_GROUP_DESC: Record<PackPickerCategory, { zh: string; en: string }> = {
  beauty: {
    zh: "使用中看涂抹/使用动作；使用场景是更宽的生活环境；场景氛围偏空间气质。有人时尽量统一人物。",
    en: "In-use shows applying/using; lifestyle is a wider real place; atmosphere is mood/space. Keep the same person when people appear.",
  },
  fashion: {
    zh: "使用中看穿上/戴上/穿在脚上；使用场景是更宽搭配环境；场景氛围偏气质大片。统一人物形象。",
    en: "In-use is worn on body/feet/as accessory; lifestyle is a wider styling place; atmosphere is mood. Keep one model.",
  },
  electronics: {
    zh: "使用中按设备真实用法：耳机戴耳、手机等手持在用、音箱在环境中播放——不要一律戴耳。使用场景是设备所在的生活/办公环境（更宽）；场景氛围偏空间气质。有人时统一人物。",
    en: "In-use follows the device: earbuds on ears, phones held in use, speakers playing in a room — never “on ears” for every gadget. Lifestyle is a wider place; atmosphere is mood. Keep one person when shown.",
  },
  food: {
    zh: "使用中看享用/倒出/盛装；使用场景是餐桌或厨房等更宽环境；场景氛围偏食欲与空间气质。",
    en: "In-use is serving, pouring, or enjoying; lifestyle is a wider dining/kitchen place; atmosphere is mood.",
  },
  home: {
    zh: "使用中看拿着、放着或正在用；使用场景是居家更宽环境；场景氛围偏空间气质。",
    en: "In-use is holding, placing, or actively using; lifestyle is a wider home setting; atmosphere is mood.",
  },
  general: {
    zh: "使用中按商品常理互动（不默认耳机或服装）；使用场景更宽；场景氛围偏气质。有人时统一人物。",
    en: "In-use is ordinary real-life interaction (not default earbuds or apparel); lifestyle is wider; atmosphere is mood. Keep one person when shown.",
  },
};

const GROUP_NAME: Record<string, { zh: string; en: string }> = {
  scene: { zh: "场景组", en: "Scene" },
  closeup: { zh: "特写组", en: "Close-up" },
  angles: { zh: "多角度", en: "Angles" },
  flatlay: { zh: "平铺组", en: "平铺组" },
  spec: { zh: "规格组", en: "规格组" },
  brand: { zh: "品牌组", en: "品牌组" },
};

const GROUP_DESC: Record<string, { zh: string; en: string }> = {
  closeup: {
    zh: "材质与结构近景。背景、台面、光线和色调跟左侧所选风格。美妆且参考图有人时，才可能走面部使用特写。",
    en: "Material and structure close-up. Background, surface, light, and color follow the selected style. Beauty face close-up only when the reference shows a person.",
  },
  angles: {
    zh: "同一件商品换一个清楚机位，单帧，背景跟左侧风格；不要把正面/侧面拼成一张宫格。",
    en: "One clear alternate camera angle of the same item, single frame on the selected style's background — no multi-view collage.",
  },
  flatlay: {
    zh: "俯拍平铺，台面跟左侧风格。",
    en: "Overhead flat lay on the selected style's surface.",
  },
  spec: {
    zh: "卖点与对比图的背景跟左侧风格；文字事后叠上（可不填规格字）。对比图左右同一背景。",
    en: "Selling-point and compare plates use the selected style. Captions are overlaid later. Compare uses that background on both sides.",
  },
  brand: {
    zh: "开箱与配件清单；只展示原图或说明里有的配件。",
    en: "Unboxing and accessory layout; only accessories present in the source or notes.",
  },
};

const IN_USE_HINT: Record<PackPickerCategory, { zh: string; en: string }> = {
  beauty: { zh: "正在涂、正在用", en: "Applying or using on skin" },
  fashion: { zh: "穿在身上 / 鞋穿脚上 / 配饰戴好（按商品）", en: "Worn on body, on feet, or as worn accessory" },
  electronics: { zh: "按设备：耳机戴耳；手机等拿着在用；音箱在房间播放", en: "By device: on ears; handheld in use; speaker playing in a room" },
  food: { zh: "正在享用、倒出或盛装", en: "Enjoying, pouring, or serving" },
  home: { zh: "拿着、放着或正在用", en: "Held, placed, or in active use" },
  general: { zh: "按常理使用或互动（不默认耳机/服装）", en: "Ordinary use for this item (not default earbuds/apparel)" },
};

const LIFESTYLE_HINT: Record<PackPickerCategory, { zh: string; en: string }> = {
  beauty: { zh: "更宽的梳妆/生活环境里的产品", en: "Product in a wider vanity or living place" },
  fashion: { zh: "更宽的穿搭/出行环境", en: "Wider styling or on-the-go setting" },
  electronics: { zh: "设备所在的生活或桌面环境（不是戴耳特写）", en: "Living/desk environment for the device (not an on-ear close-up)" },
  food: { zh: "餐桌或厨房等更宽环境", en: "Wider dining or kitchen context" },
  home: { zh: "居家更宽环境中的产品", en: "Product in a wider home setting" },
  general: { zh: "产品所在的更宽真实环境", en: "Wider real environment where it belongs" },
};

const SHARED_HINT: Record<string, { zh: string; en: string }> = {
  scene_atmosphere: {
    zh: "偏空间与光线气质，产品仍能认清；不是使用动作特写。",
    en: "Mood and light first; product still clear — not an action close-up.",
  },
  detail: { zh: "材质/结构近景", en: "Material/structure close-up" },
  multi_angle: { zh: "单帧另一角度", en: "Single-frame other angle" },
  flatlay: { zh: "俯拍平铺", en: "Overhead flat lay" },
  color_variants: { zh: "颜色或款式陈列", en: "Colorway / merchandising views" },
  selling_points: { zh: "主卖点板，背景跟所选风格（字后叠）", en: "Hero plate on the selected style (captions later)" },
  material: { zh: "材质说明板", en: "Material plate" },
  size: { zh: "尺寸参照板", en: "Size-reference plate" },
  craft: { zh: "工艺细节板", en: "Craftsmanship plate" },
  compare: { zh: "对比分割图", en: "Split compare" },
  brand_story: { zh: "开箱氛围", en: "Unboxing story" },
  gift_accessory: { zh: "配件清单", en: "Accessory layout" },
};

function line(entry: { zh: string; en: string }, locale: PackCopyLocale): string {
  return locale === "zh" ? entry.zh : entry.en;
}

export function packGroupName(groupKey: string, locale: PackCopyLocale): string {
  const entry = GROUP_NAME[groupKey];
  return entry ? line(entry, locale) : groupKey;
}

export function packGroupDescription(
  groupKey: string,
  category: string | null | undefined,
  locale: PackCopyLocale,
): string {
  if (groupKey === "scene") return line(SCENE_GROUP_DESC[packPickerCategory(category)], locale);
  const entry = GROUP_DESC[groupKey];
  return entry ? line(entry, locale) : "";
}

export function packShotHint(
  shotKey: string,
  category: string | null | undefined,
  locale: PackCopyLocale,
): string {
  const cat = packPickerCategory(category);
  if (shotKey === "in_use") return line(IN_USE_HINT[cat], locale);
  if (shotKey === "lifestyle") return line(LIFESTYLE_HINT[cat], locale);
  const shared = SHARED_HINT[shotKey];
  return shared ? line(shared, locale) : "";
}

export function packLockCopy(locale: PackCopyLocale): { label: string; help: string } {
  if (locale === "zh") {
    return {
      label: "锁定产品与人物一致（套图）",
      help: "默认锁定同一件商品和同一个人，不是把同一张静物场景复制多遍。各张仍按镜头职责变化（使用中、场景、特写、多角度）。取消勾选后，各张人物可以不同。",
    };
  }
  return {
    label: "Lock product & person across the pack",
    help: "On by default. Locks the same product and the same person — not the same still life copied into every slot. Each shot still follows its role (in-use, lifestyle, detail, angles). Uncheck to allow a different person in each shot.",
  };
}

export function packCustomCopy(locale: PackCopyLocale): {
  toggle: string;
  help: string;
  placeholderVisual: string;
  placeholderSpec: string;
} {
  if (locale === "zh") {
    return {
      toggle: "自定义每张图的描述（可选，默认不用填）",
      help: "不填也能按品类自动出对。需要细调时再展开；规格类文字留空则不往图上写字。",
      placeholderVisual: "选填：补充画面细调（可不填）",
      placeholderSpec: "选填：叠在图上的规格字（可不填）",
    };
  }
  return {
    toggle: "Per-shot notes (optional — leave closed)",
    help: "Leave empty — packs still generate correctly by category. Expand only to fine-tune. Empty spec fields mean no caption text is drawn.",
    placeholderVisual: "Optional visual note (can be empty)",
    placeholderSpec: "Optional caption for overlay (can be empty)",
  };
}
