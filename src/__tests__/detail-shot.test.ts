import { describe, expect, it } from "vitest";
import {
  applyPackPromptGuards,
  ATMOSPHERE_DISTINCT_COMPOSITION,
  BEAUTY_PERSON_CLOSEUP_PROMPT,
  COMPARE_NAMED_DIFFERENCES,
  COMPARE_ONLY_REAL_ATTRIBUTES,
  COMPARE_SPLIT_LAYOUT,
  copyListsMultipleColors,
  extraPackInstructions,
  JEWELRY_SILHOUETTE_LOCK,
  LIFESTYLE_DISTINCT_COMPOSITION,
  MULTI_ANGLE_SINGLE_FRAME,
  NO_SCENE_STYLE_ON_NON_SCENE,
  PRODUCT_PERSON_FIDELITY,
  NO_ELECTRONICS_ON_NONELECTRONIC,
  NO_INVENTED_ACCESSORIES,
  NO_SOURCE_WATERMARK,
  NO_UNSEEN_STRUCTURE,
  packShotTemplatePatch,
  packStyleLocked,
  planPackShot,
  FEET_PORTRAIT_LOCK,
  personLockEnabled,
  PORTRAIT_REFERENCE_LOCK,
  PRODUCT_MACRO_LOCK,
  SELLING_POINTS_UNCHANGED_PRODUCT,
  shotIncludesPerson,
  SINGLE_COLOR_MERCHANDISING,
  SOURCE_STRUCTURE_LOCK,
} from "@/lib/generate/detail-shot";

const product = "https://cdn.example/earrings.jpg";
const reference = "https://cdn.example/generated-face.png";

describe("pack detail close-ups", () => {
  it("keeps the product image for apparel and does not use a beauty smear prompt", () => {
    const plan = planPackShot({
      detailKey: "detail",
      category: "fashion",
      productImageUrl: product,
      referenceImageUrl: reference,
      referenceHasPerson: true,
      contextText: "a model wearing gold earrings",
    });
    expect(plan.mode).toBe("product_macro");
    expect(plan.productImageUrl).toBe(product);
    expect(plan.productImageUrl).not.toBe("");
    expect(plan.referenceImageUrl).toBe(reference);
    expect(plan.promptOverride).toBeUndefined();
    expect(plan.omitCategoryHint).toBe(true);
    expect(PRODUCT_MACRO_LOCK).not.toContain("visible in use (on skin");
    expect(BEAUTY_PERSON_CLOSEUP_PROMPT).toContain("on skin");
  });

  it("allows a face close-up for beauty only when the reference contains a person, and still sends the product", () => {
    const withPerson = planPackShot({
      detailKey: "detail",
      category: "beauty",
      productImageUrl: product,
      referenceImageUrl: reference,
      contextText: "model applying cream on her face",
    });
    expect(withPerson.mode).toBe("beauty_person_closeup");
    expect(withPerson.productImageUrl).toBe(product);
    expect(withPerson.promptOverride).toBe(BEAUTY_PERSON_CLOSEUP_PROMPT);

    const productOnly = planPackShot({
      detailKey: "detail",
      category: "beauty",
      productImageUrl: product,
      referenceImageUrl: reference,
      contextText: "glass serum bottle on a dark shelf",
      referenceHasPerson: false,
    });
    expect(productOnly.mode).toBe("product_macro");
    expect(productOnly.promptOverride).toBeUndefined();
    expect(productOnly.productImageUrl).toBe(product);
  });

  it("keeps the original product as the subject when style-lock supplies a reference", () => {
    for (const detailKey of ["in_use", "lifestyle", "scene_atmosphere", "detail"] as const) {
      const plan = planPackShot({
        detailKey,
        category: "fashion",
        productImageUrl: product,
        referenceImageUrl: reference,
        referenceHasPerson: true,
        contextText: "a model wearing the gold earrings",
      });
      expect(plan.productImageUrl, detailKey).toBe(product);
      expect(plan.productImageUrl, detailKey).not.toBe(reference);
      if (detailKey === "detail") {
        expect(plan.mode, detailKey).toBe("product_macro");
        expect(plan.referenceImageUrl, detailKey).toBe(reference);
        expect(plan.promptOverride, detailKey).toBeUndefined();
      } else {
        expect(plan.referenceImageUrl, detailKey).toBe(reference);
        expect(plan.mode, detailKey).toBe("scene_reference");
      }
    }
  });

  it("locks the same product and style only when style-lock is on, and always forbids source watermarks", () => {
    expect(packStyleLocked({ baseStyle: "金色耳环，手工金饰" })).toBe(true);
    expect(packStyleLocked({ referenceImageUrl: reference })).toBe(true);
    expect(packStyleLocked({ baseStyle: "  ", referenceImageUrl: "" })).toBe(false);

    const locked = applyPackPromptGuards("flatlay of the earrings", {
      detailKey: "flatlay",
      styleLocked: true,
    });
    expect(locked).toContain(PRODUCT_PERSON_FIDELITY);
    expect(locked).toContain("color, material, and overall shape language");
    expect(locked).toContain("not copying one still life");
    expect(locked).toContain("Close lids and cases fully");
    expect(locked).toContain(NO_SCENE_STYLE_ON_NON_SCENE);
    expect(locked).toContain("AI生成");
    expect(locked).toContain("即梦AI");
    expect(locked.toLowerCase()).toContain("do not reproduce");
    expect(NO_SOURCE_WATERMARK).toContain("corner mark");

    const open = applyPackPromptGuards("flatlay of the earrings", {
      detailKey: "flatlay",
      styleLocked: false,
    });
    expect(open).not.toContain("Style lock is");
    expect(open).toContain(NO_SOURCE_WATERMARK);
    expect(open).toContain(NO_SCENE_STYLE_ON_NON_SCENE);
  });

  it("asks multi-angle shots for one frame instead of a panel collage", () => {
    const prompt = applyPackPromptGuards("gold earrings angles", {
      detailKey: "multi_angle",
      styleLocked: true,
    });
    expect(prompt).toContain(MULTI_ANGLE_SINGLE_FRAME);
    expect(prompt).toContain("Single frame only");
    expect(prompt.toLowerCase()).toContain("do not collage");
    expect(prompt).not.toContain("Every panel");
    expect(prompt).not.toContain("2×2");
    expect(prompt).not.toContain("ear post");
    expect(prompt).not.toContain("背扣");
    expect(MULTI_ANGLE_SINGLE_FRAME.toLowerCase()).not.toContain("equal spacing");
    expect(MULTI_ANGLE_SINGLE_FRAME.toLowerCase()).not.toContain("#ffffff");
    expect(prompt).toContain(PRODUCT_PERSON_FIDELITY);
    expect(prompt).toContain("skin tone");
    expect(prompt).toContain(NO_SOURCE_WATERMARK);
    expect(prompt).toContain(NO_SCENE_STYLE_ON_NON_SCENE);
  });
});

describe("single-color merchandising and compare fidelity", () => {
  it("treats one named color as a single SKU, including a generic colors word", () => {
    expect(copyListsMultipleColors("gold earrings colors")).toBe(false);
    expect(copyListsMultipleColors("金色耳环")).toBe(false);
    expect(copyListsMultipleColors("closed white charging case")).toBe(false);
    expect(copyListsMultipleColors("")).toBe(false);
    expect(copyListsMultipleColors("gold and silver hoops")).toBe(true);
    expect(copyListsMultipleColors("black / white cases")).toBe(true);
    expect(copyListsMultipleColors("rose gold studs")).toBe(false);
  });

  it("replaces the color board when the copy names only one color", () => {
    const single = packShotTemplatePatch("color_variants", "gold earrings colors");
    expect(single.composition).toBe(SINGLE_COLOR_MERCHANDISING);
    expect(single.composition?.toLowerCase()).not.toContain("horizontal grid");
    expect(single.composition).toContain("C-shape");
    expect(single.camera).toContain("Do not build a color grid");
    expect(single.camera?.toLowerCase()).not.toContain("horizontal grid");

    const many = packShotTemplatePatch("color_variants", "gold and silver hoops");
    expect(many.composition).toBeUndefined();
  });

  it("lets compare contrast only real attributes and forbids an invented colorway or logo", () => {
    const single = packShotTemplatePatch("compare", "closed white charging case");
    expect(single.composition?.startsWith(COMPARE_SPLIT_LAYOUT)).toBe(true);
    expect(single.composition).toContain("side by side");
    expect(single.composition).toContain("vertical dividing line centered");
    expect(single.composition).toContain("equal product scale both sides");
    expect(single.composition).not.toContain("identical lighting and scale both sides");
    expect(single.composition).toContain("a difference a viewer can name in one sentence");
    expect(single.composition).toContain("Do not deliver near-duplicates");
    expect(single.composition).toContain(COMPARE_ONLY_REAL_ATTRIBUTES);
    expect(single.composition).toContain("do not invent a second colorway");
    expect(single.composition).toContain("logo");
    expect(single.composition).toContain("garbled lettering");
    expect(single.composition).toContain("under-glow");
    expect(single.composition).toContain("Do not change the product's appearance");
    expect(single.composition).toContain("do not fabricate one and do not produce two nearly identical frames");
    expect(single.composition).toContain("the only allowed contrast is camera angle and lighting finish of this same unchanged product, and that contrast must be obvious");
    expect(single.lighting).toBeUndefined();
    expect(single.camera).toBeUndefined();

    const named = packShotTemplatePatch("compare", "black and white cases");
    expect(named.composition?.startsWith(COMPARE_SPLIT_LAYOUT)).toBe(true);
    expect(named.composition).toContain("side by side");
    expect(named.composition).toContain("vertical dividing line centered");
    expect(named.composition).toContain(COMPARE_NAMED_DIFFERENCES);
    expect(named.composition).toContain("Do not invent an extra colorway");
    expect(named.composition).toContain("do not use the exact same angle on both sides");
    expect(named.composition).not.toContain(COMPARE_ONLY_REAL_ATTRIBUTES);
  });

  it("keeps selling points from inventing a brand, callouts, or prompt text", () => {
    expect(SELLING_POINTS_UNCHANGED_PRODUCT).toContain("do not invent a logo");
    expect(SELLING_POINTS_UNCHANGED_PRODUCT).toContain("wordmark");
    expect(SELLING_POINTS_UNCHANGED_PRODUCT).toContain("under-glow");
    expect(SELLING_POINTS_UNCHANGED_PRODUCT).toContain("without changing its appearance");
    expect(SELLING_POINTS_UNCHANGED_PRODUCT).toContain("keep that lettering exactly as in the source");
    expect(SELLING_POINTS_UNCHANGED_PRODUCT).toContain("Do not paint callouts, leader lines, feature labels, slogans, captions, style names, or any marketing typography");
    expect(SELLING_POINTS_UNCHANGED_PRODUCT).toContain("Do not paint a bottom bar");
    expect(SELLING_POINTS_UNCHANGED_PRODUCT).toContain("overlaid later by the system in real type");
    expect(SELLING_POINTS_UNCHANGED_PRODUCT).toContain('Never render prompt instructions such as "Product in clean style" as visible text.');
  });
});

describe("pack fidelity instructions", () => {
  it("locks jewelry silhouette, including a closed bezel and a matched pair", () => {
    const lines = extraPackInstructions({
      detailKey: "multi_angle",
      category: "fashion",
      copy: "gold earrings with a tight wavy bezel",
    });
    expect(lines).toContain(JEWELRY_SILHOUETTE_LOCK);
    expect(lines).toContain(NO_UNSEEN_STRUCTURE);
    expect(lines).toContain(SOURCE_STRUCTURE_LOCK);
    expect(JEWELRY_SILHOUETTE_LOCK).toContain("matched pair");
    expect(JEWELRY_SILHOUETTE_LOCK).toContain("C-shape");
    expect(JEWELRY_SILHOUETTE_LOCK).toContain("tight wavy bezel");
  });

  it("blocks invented unboxing accessories and cables on a non-electronic product", () => {
    const story = extraPackInstructions({
      detailKey: "brand_story",
      category: "home",
      copy: "enclosed litter box",
    });
    expect(story).toContain(NO_INVENTED_ACCESSORIES);
    expect(NO_INVENTED_ACCESSORIES).toContain("scoops");
    expect(NO_INVENTED_ACCESSORIES).toContain("charging cable");
    expect(story).not.toContain(NO_ELECTRONICS_ON_NONELECTRONIC);

    const lifestyle = extraPackInstructions({
      detailKey: "lifestyle",
      category: "home",
      copy: "enclosed litter box",
    });
    expect(lifestyle).toContain(NO_ELECTRONICS_ON_NONELECTRONIC);
    expect(lifestyle).toContain(SOURCE_STRUCTURE_LOCK);
    expect(SOURCE_STRUCTURE_LOCK).toContain("chimney");
    expect(SOURCE_STRUCTURE_LOCK.toLowerCase()).toContain("stickers");
  });

  it("does not treat an electronics pack as a non-electronic product", () => {
    const lines = extraPackInstructions({
      detailKey: "lifestyle",
      category: "electronics",
      copy: "closed white charging case",
    });
    expect(lines).not.toContain(NO_ELECTRONICS_ON_NONELECTRONIC);
    expect(lines).toContain(SOURCE_STRUCTURE_LOCK);
  });

  it("makes usage and atmosphere compositions different frames", () => {
    expect(LIFESTYLE_DISTINCT_COMPOSITION).toContain("wider than in-use");
    expect(LIFESTYLE_DISTINCT_COMPOSITION).toContain("atmosphere hero");
    expect(ATMOSPHERE_DISTINCT_COMPOSITION).toContain("Spatial mood");
    expect(ATMOSPHERE_DISTINCT_COMPOSITION).toContain("Lone product hero");
    expect(ATMOSPHERE_DISTINCT_COMPOSITION).toContain("distinct from in_use and lifestyle");
    expect(LIFESTYLE_DISTINCT_COMPOSITION).not.toBe(ATMOSPHERE_DISTINCT_COMPOSITION);
  });

  it("passes a portrait into color variants and not into a product-only angle shot", () => {
    expect(shotIncludesPerson({ detailKey: "color_variants", category: "fashion", contextText: "gold earrings" })).toBe(true);
    expect(shotIncludesPerson({ detailKey: "lifestyle", category: "fashion", contextText: "gold earrings" })).toBe(true);
    expect(shotIncludesPerson({ detailKey: "in_use", category: "home", contextText: "litter box" })).toBe(false);
    expect(shotIncludesPerson({ detailKey: "in_use", category: "home", contextText: "ceramic mug" })).toBe(true);
    expect(shotIncludesPerson({ detailKey: "in_use", category: "electronics", contextText: "bluetooth speaker" })).toBe(false);
    expect(shotIncludesPerson({ detailKey: "in_use", category: "electronics", contextText: "蓝牙耳机 white charging case" })).toBe(true);
    const caseStill = "https://cdn.example/charging-case.jpg";
    const buds = planPackShot({
      detailKey: "in_use",
      category: "electronics",
      productImageUrl: product,
      referenceImageUrl: caseStill,
      contextText: "蓝牙耳机 white charging case",
    });
    expect(buds.productImageUrl).toBe(product);
    expect(buds.referenceImageUrl).toBeUndefined();
    const budsFace = planPackShot({
      detailKey: "in_use",
      category: "electronics",
      productImageUrl: product,
      referenceImageUrl: caseStill,
      portraitImageUrl: reference,
      contextText: "TWS earbuds",
    });
    expect(budsFace.referenceImageUrl).toBe(reference);
    const phone = planPackShot({
      detailKey: "in_use",
      category: "electronics",
      productImageUrl: product,
      referenceImageUrl: caseStill,
      contextText: "智能手机",
    });
    expect(phone.referenceImageUrl).toBe(caseStill);
    const atmosphere = planPackShot({
      detailKey: "scene_atmosphere",
      category: "electronics",
      productImageUrl: product,
      referenceImageUrl: caseStill,
      contextText: "蓝牙耳机",
    });
    expect(atmosphere.referenceImageUrl).toBe(caseStill);
    expect(planPackShot({
      detailKey: "in_use",
      category: "beauty",
      productImageUrl: product,
      referenceImageUrl: caseStill,
      contextText: "精华液",
    }).referenceImageUrl).toBe(caseStill);
    expect(planPackShot({
      detailKey: "in_use",
      category: "fashion",
      productImageUrl: product,
      referenceImageUrl: caseStill,
      contextText: "棉拖鞋",
    }).referenceImageUrl).toBe(caseStill);
    expect(shotIncludesPerson({ detailKey: "lifestyle", category: "home", contextText: "litter box on a rug" })).toBe(false);
    expect(shotIncludesPerson({ detailKey: "scene_atmosphere", category: "home", contextText: "litter box" })).toBe(false);
    expect(shotIncludesPerson({ detailKey: "multi_angle", category: "electronics", contextText: "front of the case" })).toBe(false);

    const colors = planPackShot({
      detailKey: "color_variants",
      category: "fashion",
      productImageUrl: product,
      referenceImageUrl: product,
      portraitImageUrl: reference,
      contextText: "gold earrings",
    });
    expect(colors.productImageUrl).toBe(product);
    expect(colors.referenceImageUrl).toBe(reference);
    expect(colors.omitCategoryHint).toBe(true);

    const angle = planPackShot({
      detailKey: "multi_angle",
      category: "fashion",
      productImageUrl: product,
      referenceImageUrl: product,
      portraitImageUrl: reference,
      contextText: "gold earrings",
    });
    expect(angle.referenceImageUrl).toBe(product);
    expect(angle.referenceImageUrl).not.toBe(reference);

    const locked = extraPackInstructions({
      detailKey: "color_variants",
      category: "fashion",
      copy: "gold earrings",
      lockPortrait: true,
    });
    expect(locked).toContain(PORTRAIT_REFERENCE_LOCK);
    expect(PORTRAIT_REFERENCE_LOCK).toContain("same features");
    expect(PORTRAIT_REFERENCE_LOCK).toContain("same skin tone");
  });

  it("locks the person by default and lets an explicit opt-out turn it off", () => {
    expect(personLockEnabled(undefined)).toBe(true);
    expect(personLockEnabled(true)).toBe(true);
    expect(personLockEnabled(false)).toBe(false);
  });

  it("carries an earbuds portrait into lifestyle and keeps product still lifes person-free", () => {
    expect(shotIncludesPerson({ detailKey: "lifestyle", category: "electronics", contextText: "蓝牙耳机" })).toBe(true);
    expect(shotIncludesPerson({ detailKey: "lifestyle", category: "electronics", contextText: "bluetooth speaker on a shelf" })).toBe(false);
    expect(shotIncludesPerson({ detailKey: "scene_atmosphere", category: "electronics", contextText: "蓝牙耳机" })).toBe(false);
    expect(shotIncludesPerson({ detailKey: "scene_atmosphere", category: "electronics", contextText: "模特在咖啡厅戴着耳机" })).toBe(true);
    for (const detailKey of ["detail", "multi_angle", "flatlay", "selling_points", "compare"]) {
      expect(shotIncludesPerson({ detailKey, category: "electronics", contextText: "模特戴着蓝牙耳机" }), detailKey).toBe(false);
    }

    const caseStill = "https://cdn.example/charging-case.jpg";
    const worn = planPackShot({
      detailKey: "lifestyle",
      category: "electronics",
      productImageUrl: product,
      referenceImageUrl: caseStill,
      portraitImageUrl: reference,
      contextText: "蓝牙耳机",
    });
    expect(worn.productImageUrl).toBe(product);
    expect(worn.referenceImageUrl).toBe(reference);

    const caseOnly = planPackShot({
      detailKey: "lifestyle",
      category: "electronics",
      productImageUrl: product,
      referenceImageUrl: caseStill,
      contextText: "蓝牙耳机 white charging case",
    });
    expect(caseOnly.referenceImageUrl).toBeUndefined();

    const atmosphere = planPackShot({
      detailKey: "scene_atmosphere",
      category: "electronics",
      productImageUrl: product,
      referenceImageUrl: caseStill,
      portraitImageUrl: reference,
      contextText: "蓝牙耳机",
    });
    expect(atmosphere.referenceImageUrl).toBe(caseStill);
    expect(atmosphere.referenceImageUrl).not.toBe(reference);
    const atmosphereWithPerson = planPackShot({
      detailKey: "scene_atmosphere",
      category: "electronics",
      productImageUrl: product,
      referenceImageUrl: caseStill,
      portraitImageUrl: reference,
      contextText: "模特在咖啡厅戴着耳机",
    });
    expect(atmosphereWithPerson.referenceImageUrl).toBe(reference);

    for (const detailKey of ["detail", "multi_angle", "flatlay", "selling_points", "compare"] as const) {
      const still = planPackShot({
        detailKey,
        category: "electronics",
        productImageUrl: product,
        referenceImageUrl: caseStill,
        portraitImageUrl: reference,
        contextText: "模特戴着蓝牙耳机",
      });
      expect(still.referenceImageUrl, detailKey).not.toBe(reference);
    }
  });

  it("keeps the same feet, skin tone, and pants when a footwear portrait is locked", () => {
    expect(shotIncludesPerson({ detailKey: "in_use", category: "fashion", contextText: "棉拖鞋" })).toBe(true);
    expect(shotIncludesPerson({ detailKey: "lifestyle", category: "fashion", contextText: "棉拖鞋" })).toBe(true);
    expect(shotIncludesPerson({ detailKey: "detail", category: "fashion", contextText: "棉拖鞋" })).toBe(false);
    const lines = extraPackInstructions({
      detailKey: "lifestyle",
      category: "fashion",
      copy: "棉拖鞋",
      lockPortrait: true,
    });
    expect(lines).toContain(FEET_PORTRAIT_LOCK);
    expect(lines).not.toContain(PORTRAIT_REFERENCE_LOCK);
    expect(FEET_PORTRAIT_LOCK).toContain("same feet");
    expect(FEET_PORTRAIT_LOCK).toContain("same skin tone");
    expect(FEET_PORTRAIT_LOCK).toContain("same pants");
    const worn = planPackShot({
      detailKey: "lifestyle",
      category: "fashion",
      productImageUrl: product,
      referenceImageUrl: product,
      portraitImageUrl: reference,
      contextText: "棉拖鞋",
    });
    expect(worn.referenceImageUrl).toBe(reference);
  });
});
