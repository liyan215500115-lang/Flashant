import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { STYLE_PROMPTS } from "@/lib/ai/style-prompts";
import { planSellingPointCaption, visibleSellingTrait } from "@/lib/generate/selling-point-caption";

async function redPlate(): Promise<Buffer> {
  const swatch = await sharp({
    create: { width: 80, height: 50, channels: 3, background: { r: 220, g: 30, b: 40 } },
  }).png().toBuffer();
  return sharp({
    create: { width: 220, height: 220, channels: 3, background: { r: 255, g: 255, b: 255 } },
  }).composite([{ input: swatch, top: 24, left: 70 }]).png().toBuffer();
}

describe("selling point caption", () => {
  it("uses the user's spec text and ignores other product copy", () => {
    const plan = planSellingPointCaption({
      specText: "温和保湿",
      productTitle: "别的名字",
      productNotes: "轻巧贴耳",
      baseStyle: "Product in clean style",
      shotPrompt: "核心卖点",
    });
    expect(plan).toEqual({ text: "温和保湿", source: "spec", script: "zh" });
  });

  it("uses product notes when spec text is empty", () => {
    const plan = planSellingPointCaption({
      specText: "",
      productTitle: "陶瓷杯",
      productNotes: "925银，日常佩戴",
      shotPrompt: "核心卖点",
    });
    expect(plan.source).toBe("info");
    expect(plan.text).toBe("925银，日常佩戴");
  });

  it("uses the product title when notes are only a style or a shot name", () => {
    const plan = planSellingPointCaption({
      specText: "Product in clean style",
      productTitle: "磨砂陶瓷杯",
      productNotes: "核心卖点",
      baseStyle: "dark_moody",
      shotPrompt: "selling points",
    });
    expect(plan).toMatchObject({ text: "磨砂陶瓷杯", source: "info" });
    expect(plan.text).not.toMatch(/Product in .+ style|核心卖点|selling point|dark_moody|clean style/i);
  });

  it("does not turn a style template, a style name, or a shot name into the caption", () => {
    const white = STYLE_PROMPTS.find((style) => style.key === "white");
    expect(white).toBeTruthy();
    const plan = planSellingPointCaption({
      specText: "",
      productTitle: "纯白底",
      productNotes: white?.promptFluxZh,
      baseStyle: "White BG",
      shotPrompt: "核心卖点 — 请写成大字",
    });
    expect(plan.source).toBe("image");
    expect(plan.text).toBe("");
    expect(planSellingPointCaption({
      specText: "",
      productTitle: "20260312 draft",
      productNotes: "clean style",
      shotPrompt: "core selling points",
    }).text).toBe("");
  });

  it("does not invent a number, a certification, or an efficacy claim", () => {
    const plan = planSellingPointCaption({
      specText: "",
      productTitle: "手工陶杯",
      productNotes: "",
      shotPrompt: "",
    });
    expect(plan.text).toBe("手工陶杯");
    expect(plan.text).not.toMatch(/\d|保湿|认证|防水|IP|SPF|ml/i);
  });

  it("reads a color from the plate when no written fact remains", async () => {
    const trait = await visibleSellingTrait(await redPlate(), "en");
    expect(trait).toBe("Red look");
    expect(trait).not.toMatch(/\d|Product in|核心卖点|clean style|selling point/i);
    const zh = await visibleSellingTrait(await redPlate(), "zh");
    expect(zh).toBe("红色外观");
    expect(zh).not.toMatch(/\d/);
  });
});
