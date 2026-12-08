/**
 * Default pack shots per category. Electronics stays without in_use so the
 * recommended count and the credit charge do not change. A manually checked
 * in_use shot is still generated.
 */
export const CATEGORY_RECOMMENDED_SHOTS: Record<string, readonly string[]> = {
  beauty: ["selling_points", "detail", "material", "craft", "lifestyle", "scene_atmosphere"],
  fashion: ["in_use", "multi_angle", "detail", "flatlay", "color_variants", "lifestyle"],
  electronics: ["selling_points", "multi_angle", "detail", "compare", "lifestyle", "scene_atmosphere"],
  food: ["selling_points", "detail", "material", "flatlay", "lifestyle", "brand_story"],
  home: ["lifestyle", "scene_atmosphere", "in_use", "multi_angle", "flatlay", "brand_story"],
  general: ["selling_points", "detail", "multi_angle", "lifestyle"],
};
