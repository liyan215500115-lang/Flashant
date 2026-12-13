import { describe, expect, it } from "vitest";
import { STYLE_PROMPTS } from "@/lib/ai/style-prompts";
import {
  classifyUsageMode,
  stripInUseWearOnEarsBlockers,
  usageInsert,
  usageRequiresPerson,
  USAGE_APPLY_ON_SKIN_EN,
  USAGE_ELECTRONICS_OTHER_EN,
  USAGE_GENERIC_INTERACT_EN,
  USAGE_HOLD_IN_HAND_EN,
  USAGE_HOLD_OR_PLACE_EN,
  USAGE_STATE_LOCK_ALLOWS_CHANGE,
  USAGE_STATE_MAY_CHANGE,
  USAGE_WEAR_ON_EARS_EN,
  USAGE_WEAR_ON_FEET_EN,
  wearOnEarsClosingConstraint,
  WEAR_ON_EARS_CASE_ONLY_BAN,
} from "@/lib/generate/usage-mode";
import { CATEGORY_RECOMMENDED_SHOTS } from "@/lib/generate/pack-recommendations";
import { allowSceneStyleLighting, packShotFollowsSelectedStyle, stripStyleEssays } from "@/lib/generate/scene-style";
import {
  FIDELITY_EN,
  MULTI_ANGLE_SINGLE_FRAME,
  NO_SCENE_STYLE_ON_NON_SCENE,
  PRODUCT_PERSON_FIDELITY,
} from "@/lib/generate/detail-shot";

const cyber = STYLE_PROMPTS.find((style) => style.key === "cyberpunk")!;

describe("usage mode classification", () => {
  it("keeps a bottled serum on apply_on_skin when the category is beauty", () => {
    const mode = classifyUsageMode({
      category: "beauty",
      texts: ["bottled serum", "glass bottle", "精华液"],
    });
    expect(mode).toBe("apply_on_skin");
    expect(usageInsert(mode, "beauty")).toBe(USAGE_APPLY_ON_SKIN_EN);
    expect(usageInsert(mode, "beauty")).not.toBe(USAGE_HOLD_OR_PLACE_EN);
    expect(usageInsert(mode, "beauty")).toContain("Person required.");
    expect(usageRequiresPerson(mode, "bottled serum")).toBe(true);
  });

  it("does not let the word bottle override food or electronics", () => {
    expect(classifyUsageMode({ category: "food", texts: ["wine bottle"] })).toBe("consume_serve");
    expect(classifyUsageMode({ category: "electronics", texts: ["glass bottle"] })).toBe("generic_interact");
    expect(usageInsert("generic_interact", "electronics")).toBe(USAGE_ELECTRONICS_OTHER_EN);
    expect(classifyUsageMode({ category: "home", texts: ["bottled serum"] })).toBe("hold_or_place_use");
    expect(usageInsert("hold_or_place_use", "home")).toBe(USAGE_HOLD_OR_PLACE_EN);
    expect(usageInsert("hold_or_place_use", "home")).not.toContain("applying or using this beauty product");
  });

  it("wears audio on ears even when the reference text is only a charging case", () => {
    const mode = classifyUsageMode({
      category: "electronics",
      texts: ["蓝牙耳机", "white charging case only"],
    });
    expect(mode).toBe("wear_on_ears");
    expect(usageInsert(mode, "electronics")).toBe(USAGE_WEAR_ON_EARS_EN);
    expect(usageInsert(mode, "electronics")).toContain("charging case");
    expect(usageInsert(mode, "electronics")).not.toMatch(/airpods|ipad|kindle/i);
    expect(usageRequiresPerson(mode, "charging case")).toBe(true);
    expect(classifyUsageMode({
      category: "electronics",
      texts: ["AirPods", "charging case"],
    })).toBe("wear_on_ears");
  });

  it("splits the rest of electronics into hand, speaker, and conservative handling", () => {
    expect(classifyUsageMode({ category: "electronics", texts: ["smartphone"] })).toBe("hold_in_hand");
    expect(usageInsert("hold_in_hand", "electronics")).toBe(USAGE_HOLD_IN_HAND_EN);
    expect(usageInsert("hold_in_hand", "electronics")).toContain("Do NOT place this item on ears.");
    expect(classifyUsageMode({ category: "electronics", texts: ["bluetooth speaker"] })).toBe("ambient_play");
    expect(usageRequiresPerson("ambient_play", "bluetooth speaker")).toBe(false);
    expect(classifyUsageMode({ category: "electronics", texts: ["桌面路由器"] })).toBe("generic_interact");
    expect(usageInsert("generic_interact", "electronics")).toContain("operated or handled");
    expect(usageInsert("generic_interact", "electronics")).not.toContain("worn on a real person's ears");
  });

  it("does not default an empty or general category to ears or clothing", () => {
    for (const category of ["", "general", null, undefined]) {
      const mode = classifyUsageMode({ category, texts: ["", "white box"] });
      expect(mode).toBe("generic_interact");
      expect(usageInsert(mode, category)).toBe(USAGE_GENERIC_INTERACT_EN);
      expect(usageInsert(mode, category)).not.toContain("worn on a real person's ears");
      expect(usageInsert(mode, category)).not.toContain("garment is worn");
    }
    expect(classifyUsageMode({ category: "", texts: ["bottle"] })).toBe("generic_interact");
    expect(classifyUsageMode({ category: "general", texts: ["cotton slippers"] })).toBe("wear_on_feet");
    expect(usageInsert("wear_on_feet", "general")).toBe(USAGE_WEAR_ON_FEET_EN);
  });

  it("keeps fashion shoes, clothes, and accessories on different modes", () => {
    expect(classifyUsageMode({ category: "fashion", texts: ["棉拖鞋"] })).toBe("wear_on_feet");
    expect(classifyUsageMode({ category: "fashion", texts: ["linen shirt"] })).toBe("wear_on_body");
    expect(classifyUsageMode({ category: "fashion", texts: ["gold earrings"] })).toBe("wear_accessory");
    expect(classifyUsageMode({ category: "fashion", texts: ["earbuds"] })).toBe("wear_on_body");
    expect(classifyUsageMode({ category: "fashion", texts: ["Galaxy Buds"] })).toBe("wear_on_body");
    expect(classifyUsageMode({ category: "fashion", texts: [] })).toBe("wear_on_body");
  });

  it("recognizes short wearable-audio names without treating a speaker as earbuds", () => {
    expect(classifyUsageMode({ category: "electronics", texts: ["Galaxy Buds", "charging case"] })).toBe("wear_on_ears");
    expect(classifyUsageMode({ category: "electronics", texts: ["真无线"] })).toBe("wear_on_ears");
    expect(classifyUsageMode({ category: "electronics", texts: ["耳麦"] })).toBe("wear_on_ears");
    expect(classifyUsageMode({ category: "general", texts: ["Galaxy Buds"] })).toBe("generic_interact");
    expect(classifyUsageMode({ category: "electronics", texts: ["真无线音箱"] })).toBe("ambient_play");
    expect(classifyUsageMode({ category: "electronics", texts: ["蓝牙音箱"] })).toBe("ambient_play");
    expect(usageInsert("ambient_play", "electronics")).not.toContain("worn on a real person's ears");
  });

  it("strips case-only and keep-identical lines, and keeps a note that already wears the buds", () => {
    const vision = `使用中 — 白色椭圆充电盒盖合，居中放在湿暗反光地面上。保持产品与参考图完全一致，仅换成此霓虹赛博环境。${cyber.promptFlux}`;
    const stripped = stripInUseWearOnEarsBlockers(vision);
    expect(stripped).not.toContain("充电盒");
    expect(stripped).not.toContain("完全一致");
    expect(stripped).not.toContain("仅换成");
    expect(stripped.toLowerCase()).not.toContain("keep the product identical");
    const kept = stripInUseWearOnEarsBlockers("通勤时把耳塞戴在耳朵上，充电盒可以不出镜");
    expect(kept).toContain("戴在耳朵上");
    expect(kept).toContain("充电盒");
  });

  it("puts the case-only ban after the lock sentences that allow a usage-state change", () => {
    expect(FIDELITY_EN).toContain(USAGE_STATE_MAY_CHANGE);
    expect(PRODUCT_PERSON_FIDELITY).toContain(USAGE_STATE_LOCK_ALLOWS_CHANGE);
    const closing = wearOnEarsClosingConstraint();
    expect(closing).toContain(USAGE_WEAR_ON_EARS_EN);
    expect(closing).toContain("Person required.");
    expect(closing).toContain(WEAR_ON_EARS_CASE_ONLY_BAN);
    expect(closing.lastIndexOf(WEAR_ON_EARS_CASE_ONLY_BAN)).toBeGreaterThan(closing.indexOf(USAGE_WEAR_ON_EARS_EN));
    expect(closing.lastIndexOf(USAGE_STATE_MAY_CHANGE)).toBeGreaterThan(closing.lastIndexOf(WEAR_ON_EARS_CASE_ONLY_BAN));
  });

  it("keeps electronics recommendations free of in_use", () => {
    expect(CATEGORY_RECOMMENDED_SHOTS.electronics).not.toContain("in_use");
    expect(CATEGORY_RECOMMENDED_SHOTS.electronics).toEqual([
      "selling_points", "multi_angle", "detail", "compare", "lifestyle", "scene_atmosphere",
    ]);
    expect(CATEGORY_RECOMMENDED_SHOTS.fashion).toContain("in_use");
    expect(CATEGORY_RECOMMENDED_SHOTS.beauty).not.toContain("in_use");
  });

  it("ignores a left-style essay when classifying the SKU", () => {
    expect(classifyUsageMode({
      category: "electronics",
      texts: [cyber.prompt, "蓝牙耳机"],
    })).toBe("wear_on_ears");
    expect(stripStyleEssays(`细节特写 — ${cyber.prompt}`)).not.toContain("neon-tinged");
    expect(stripStyleEssays(`细节特写 — ${cyber.prompt}`)).toContain("细节特写");
  });
});

describe("scene lighting gate", () => {
  it("keeps person-scene routing on three shots and sends the selected style to the whole pack", () => {
    for (const key of ["in_use", "lifestyle", "scene_atmosphere"]) {
      expect(allowSceneStyleLighting(key)).toBe(true);
      expect(packShotFollowsSelectedStyle(key)).toBe(true);
    }
    for (const key of ["detail", "multi_angle", "selling_points", "material", "size", "craft", "compare", "flatlay", "color_variants", "brand_story", "gift_accessory"]) {
      expect(allowSceneStyleLighting(key)).toBe(false);
      expect(packShotFollowsSelectedStyle(key)).toBe(true);
    }
  });

  it("uses the single-frame multi-angle sentence and the product-person lock", () => {
    expect(MULTI_ANGLE_SINGLE_FRAME).toContain("Single frame only");
    expect(MULTI_ANGLE_SINGLE_FRAME).toContain("Do not collage");
    expect(MULTI_ANGLE_SINGLE_FRAME).not.toContain("Every panel");
    expect(MULTI_ANGLE_SINGLE_FRAME).not.toContain("#FFFFFF");
    expect(NO_SCENE_STYLE_ON_NON_SCENE).toContain("wet reflective ground");
    expect(PRODUCT_PERSON_FIDELITY).toContain("not copying one still life");
    expect(FIDELITY_EN).toContain("Close cases and lids fully");
    expect(FIDELITY_EN).not.toContain("#FFFFFF");
  });
});
