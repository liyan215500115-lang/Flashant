import { COMPARE_SAME_GROUND } from "@/lib/generate/scene-style";

const WHITE_FAMILY = new Set(["white", "angles", "infographic"]);

/**
 * Rewrite shot-template grounds that would fight the selected style.
 * A null style key means a style reference image is the setting, so white
 * infinity copy is removed the same way as a non-white preset.
 */
export function styledPackComposition(
  detailKey: string,
  composition: string,
  styleKey: string | null,
): string {
  const whiteFamily = styleKey !== null && WHITE_FAMILY.has(styleKey);
  let next = composition;
  if (detailKey === "selling_points" && !whiteFamily) {
    next = next.replace(
      "a pure white infinity background",
      "the selected style's background and surface, not a pure white infinity sweep",
    );
  }
  if (detailKey === "compare") {
    const ground = whiteFamily
      ? "on one seamless pure white background shared by both halves"
      : "on one shared selected-style background, tabletop, and color tone on both halves";
    next = next.replace("on a clean pale or pure white background", ground);
    if (!next.includes(COMPARE_SAME_GROUND)) next = `${next} ${COMPARE_SAME_GROUND}`;
  }
  if (detailKey === "multi_angle" && !whiteFamily) {
    next = next.replace(
      "on a seamless white or very light neutral ground",
      "on the selected style's shared background and surface",
    );
  }
  if (detailKey === "flatlay") {
    next = next.replace(
      "No left-style wet-neon rooms.",
      "Use the pack's shared surface. Do not switch to a different tabletop.",
    );
  }
  if (detailKey === "detail") {
    next = next.replace(
      "no scene environment",
      "the visible ground and light match the pack's shared setting; this frame stays an extreme material close-up",
    );
  }
  next = next.replaceAll("No scene-style lighting.", "").replaceAll("No scene neon.", "");
  if (!whiteFamily) {
    next = next
      .replaceAll("on a clean light surface", "on the selected style's shared surface")
      .replaceAll("on a clean surface", "on the selected style's shared surface")
      .replaceAll("clean light ground", "the selected style's shared ground")
      .replaceAll("on a light ground", "on the selected style's shared ground")
      .replaceAll("a clean white background", "the selected style's shared background");
  }
  return next.replace(/[ ]{2,}/g, " ").trim();
}

export function styledPackTechnical(technical: string | undefined): string {
  if (!technical) return "";
  return technical.replaceAll("No scene-style lighting.", "").replaceAll("No scene neon.", "").replace(/[ ]{2,}/g, " ").trim();
}
