import { describe, expect, it } from "vitest";
import { STYLE_PROMPTS } from "@/lib/ai/style-prompts";
import {
  isSceneShot,
  matchSelectedStyle,
  packShotFollowsSelectedStyle,
  packShotRole,
  resolveSelectedStyle,
  sceneShotRole,
  sceneStyleHint,
} from "@/lib/generate/scene-style";

const outdoor = STYLE_PROMPTS.find((style) => style.key === "natural")!;

describe("selected scene style", () => {
  it("recognizes the full 户外自然 description in every picker variant", () => {
    expect(matchSelectedStyle(`使用场景 — ${outdoor.promptZh}`)?.key).toBe("natural");
    expect(matchSelectedStyle(outdoor.prompt)?.key).toBe("natural");
    expect(matchSelectedStyle(outdoor.promptFlux)?.key).toBe("natural");
    expect(matchSelectedStyle(outdoor.promptFluxZh)?.key).toBe("natural");
    const bria = outdoor.promptFlux.replace(/Keep the product identical to the reference image,?\s*/i, "");
    expect(matchSelectedStyle(bria)?.key).toBe("natural");
    expect(matchSelectedStyle("Product in natural style")).toBeNull();
    expect(matchSelectedStyle("DR.ALVA black bottle on a bathroom vanity")).toBeNull();
  });

  it("prefers an explicit style key, including when style lock text is absent", () => {
    expect(resolveSelectedStyle({
      sceneStyleKey: "natural",
      texts: ["Product in natural style"],
    })?.key).toBe("natural");
    expect(resolveSelectedStyle({
      sceneStyleKey: " ",
      texts: [outdoor.promptZh],
    })?.key).toBe("natural");
    expect(resolveSelectedStyle({ sceneStyleKey: "nope", texts: ["lotion"] })).toBeNull();
  });

  it("states golden-hour outdoors for 户外自然 without indoor or beauty-default lighting", () => {
    const hint = sceneStyleHint(outdoor);
    expect(hint).toContain("户外自然");
    expect(hint.toLowerCase()).toContain("golden-hour");
    expect(hint.toLowerCase()).toContain("outdoor");
    expect(hint.toLowerCase()).toContain("foliage");
    expect(hint.toLowerCase()).not.toContain("mossy");
    expect(hint.toLowerCase()).not.toContain("weathered");
    expect(hint.toLowerCase()).not.toContain("beach");
    expect(hint.toLowerCase()).not.toContain("large windows");
    expect(hint.toLowerCase()).not.toContain("charcoal");
    expect(hint.toLowerCase()).not.toContain("cyan");
    expect(hint.toLowerCase()).not.toContain("bathroom");

    expect(isSceneShot("lifestyle")).toBe(true);
    expect(isSceneShot("scene_atmosphere")).toBe(true);
    expect(isSceneShot("in_use")).toBe(true);
    expect(isSceneShot("selling_points")).toBe(false);
    expect(packShotFollowsSelectedStyle("selling_points")).toBe(true);
    expect(packShotFollowsSelectedStyle("detail")).toBe(true);
    expect(packShotFollowsSelectedStyle("compare")).toBe(true);
    expect(packShotFollowsSelectedStyle("flatlay")).toBe(true);

    const roles = ["in_use", "lifestyle", "scene_atmosphere", "detail", "multi_angle", "flatlay", "compare", "selling_points"]
      .map((key) => packShotRole(key));
    expect(new Set(roles).size).toBe(8);
    expect(packShotRole("detail")).toContain("material close-up");
    expect(packShotRole("compare")).toContain("left/right comparison");
    expect(packShotRole("selling_points")).toContain("real-font overlay");

    expect(sceneShotRole("lifestyle").toLowerCase()).toContain("wider framing");
    expect(sceneShotRole("scene_atmosphere").toLowerCase()).toContain("spatial mood");
    expect(sceneShotRole("in_use").toLowerCase()).toContain("medium-close");
    for (const key of ["lifestyle", "scene_atmosphere", "in_use"]) {
      const role = sceneShotRole(key).toLowerCase();
      expect(role).not.toContain("large windows");
      expect(role).not.toContain("bathroom");
      expect(role).not.toContain("charcoal");
      expect(role).not.toContain("practical place where it would actually be used");
    }
  });

  it("gives every left-side style its own setting line", () => {
    for (const style of STYLE_PROMPTS) {
      const hint = sceneStyleHint(style);
      expect(hint).toContain(style.zh);
      expect(hint.toLowerCase()).not.toContain("large windows");
    }
    const scene = sceneStyleHint(STYLE_PROMPTS.find((style) => style.key === "scene")!);
    expect(scene.toLowerCase()).not.toContain("wooden table");
    expect(scene.toLowerCase()).not.toContain("living room");
    const angles = sceneStyleHint(STYLE_PROMPTS.find((style) => style.key === "angles")!);
    expect(angles.toLowerCase()).toContain("single frame");
    expect(angles.toLowerCase()).not.toContain("grid");
  });

  it("keeps angles as one frame and infographic as blank space for later type", () => {
    const angles = STYLE_PROMPTS.find((style) => style.key === "angles")!;
    const info = STYLE_PROMPTS.find((style) => style.key === "infographic")!;
    expect(angles.promptFlux.toLowerCase()).toContain("not a multi-view grid");
    expect(angles.promptFluxZh).toContain("非宫格");
    expect(angles.prompt.toLowerCase()).not.toContain("clean grid");
    expect(info.promptFlux.toLowerCase()).toContain("no drawn text");
    expect(info.promptFluxZh).toContain("无自绘文字");
    expect(info.prompt).not.toContain("Amazon");
    expect(outdoor.promptFlux.toLowerCase()).not.toContain("mossy");
    expect(STYLE_PROMPTS.find((style) => style.key === "scene")!.promptFlux.toLowerCase()).not.toContain("wooden table");
  });
});
