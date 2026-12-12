import { describe, expect, it } from "vitest";
import { STYLE_PROMPTS } from "@/lib/ai/style-prompts";
import { planSellingPointCaption, qualifySellingIntroduction } from "@/lib/generate/selling-point-caption";

const ESSAY = STYLE_PROMPTS.find((style) => style.key === "white")?.promptFluxZh ?? "";

describe("selling point caption", () => {
  it("uses the user's spec text and does not read the image", () => {
    const plan = planSellingPointCaption({
      specText: "温和保湿",
      productTitle: "棉拖鞋",
      productNotes: ESSAY,
      baseStyle: ESSAY,
      shotPrompt: "核心卖点",
    });
    expect(plan).toEqual({ text: "温和保湿", source: "spec", script: "zh" });
  });

  it("leaves an empty spec for an image introduction, not the title or the style essay", () => {
    for (const title of ["棉拖鞋", "蓝牙耳机"]) {
      const plan = planSellingPointCaption({
        specText: "",
        productTitle: title,
        productNotes: ESSAY,
        baseStyle: ESSAY,
        shotPrompt: "核心卖点",
      });
      expect(plan.source).toBe("image");
      expect(plan.text).toBe("");
      expect(plan.text).not.toBe(title);
    }
  });

  it("accepts a material or use sentence and rejects a name, a color phrase, and invented claims", () => {
    expect(qualifySellingIntroduction("软棉鞋面，室内好走", { productTitle: "棉拖鞋" })).toBe("软棉鞋面，室内好走");
    expect(qualifySellingIntroduction("入耳短柄，单手可取", { productTitle: "蓝牙耳机" })).toBe("入耳短柄，单手可取");
    expect(qualifySellingIntroduction("棉拖鞋", { productTitle: "棉拖鞋" })).toBe("");
    expect(qualifySellingIntroduction("蓝牙耳机", { productTitle: "蓝牙耳机" })).toBe("");
    expect(qualifySellingIntroduction("浅色外观", { productTitle: "棉拖鞋" })).toBe("");
    expect(qualifySellingIntroduction("红色外观", { productTitle: "蓝牙耳机" })).toBe("");
    expect(qualifySellingIntroduction("Red look", { productTitle: "棉拖鞋" })).toBe("");
    expect(qualifySellingIntroduction("Product in clean style", { productTitle: "棉拖鞋" })).toBe("");
    expect(qualifySellingIntroduction("核心卖点", { productTitle: "棉拖鞋" })).toBe("");
    expect(qualifySellingIntroduction("软棉鞋面，保湿24小时", { productTitle: "棉拖鞋" })).toBe("");
    expect(qualifySellingIntroduction(ESSAY, { productTitle: "棉拖鞋" })).toBe("");
  });
});
