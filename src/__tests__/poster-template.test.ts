import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { createT, getMessages } from "@/lib/messages";
import { composePoster } from "@/lib/poster/compose";
import { normalizePosterCopy, parsePosterJob, posterCopyLines } from "@/lib/poster/copy";
import { faceIdsForLanguage, shapePosterText } from "@/lib/poster/fonts";
import type { PosterCopy } from "@/lib/poster/copy";

const COPY: PosterCopy = {
  series: "AMBER STILL 磨砂",
  title: "磨砂圆柱瓶身，厚圆片玻璃塞。",
  dek: "浅蜜琥珀色液面可见，开盖即可使用。",
  tags: [
    { en: "FROSTED", cn: "磨砂瓶身" },
    { en: "STOPPER", cn: "玻璃塞" },
    { en: "AMBER", cn: "琥珀" },
  ],
};

async function frame(width: number, height: number, paint: { left: number; top: number; width: number; height: number; color: { r: number; g: number; b: number } } | null, background: { r: number; g: number; b: number }) {
  const base = sharp({
    create: { width, height, channels: 3, background },
  });
  if (!paint) return base.png().toBuffer();
  const swatch = await sharp({
    create: { width: paint.width, height: paint.height, channels: 3, background: paint.color },
  }).png().toBuffer();
  return base.composite([{ input: swatch, left: paint.left, top: paint.top }]).png().toBuffer();
}

function job(copy: PosterCopy, template: "auto" | "A" | "B" | "C" = "B", market: "zh" | "en" | "ja" | "ko" = "zh", shotKey?: string) {
  return { template, market, copy, shotKey };
}

describe("poster copy", () => {
  it("does not invent merchant copy and drops empty layers", () => {
    expect(normalizePosterCopy(undefined)).toEqual({ series: "", title: "", dek: "", tags: [] });
    expect(parsePosterJob({ enabled: false, copy: COPY })).toBeNull();
    const empty = parsePosterJob({ enabled: true, copy: { dek: "", tags: [] } });
    expect(empty?.generatedCopy).toBe(true);
    expect(parsePosterJob({ enabled: true, copy: { dek: "only a dek", tags: [{ en: "TAG", cn: "" }] } })?.generatedCopy).toBe(false);
    expect(empty?.copy.title).toBe("");
    expect(empty?.copy.series).toBe("");
    expect(parsePosterJob({ enabled: true, market: "en", copy: { title: "Hello" } })?.generatedCopy).toBe(false);
    expect(parsePosterJob({ enabled: true, market: "en", copy: { title: "Hello" } }, "lifestyle", "ja")?.market).toBe("ja");
    expect(parsePosterJob({ enabled: true, market: "en", copy: { title: "Hello" } })?.copy).toEqual({
      series: "",
      title: "Hello",
      dek: "",
      tags: [],
    });
    expect(posterCopyLines({ title: "Hello", series: "" })).toEqual(["Hello"]);
  });

  it("lets lifestyle and scene shots carry type, and keeps brand shots unlettered", () => {
    expect(parsePosterJob({ enabled: true, copy: { title: "Hello" } }, "lifestyle")?.shotKey).toBe("lifestyle");
    expect(parsePosterJob({ enabled: true, copy: { title: "Hello" } }, "scene_atmosphere")?.shotKey).toBe("scene_atmosphere");
    expect(parsePosterJob({ enabled: true, copy: { title: "Hello" } }, "in_use")?.shotKey).toBe("in_use");
    expect(parsePosterJob({ enabled: true, copy: { title: "Hello" } }, "detail")?.shotKey).toBe("detail");
    expect(parsePosterJob({ enabled: true, copy: { title: "Hello" } }, "brand_story")).toBeNull();
    expect(parsePosterJob({ enabled: true, copy: { title: "Hello" } }, "gift_accessory")).toBeNull();
  });
});

describe("poster languages", () => {
  it("chooses a face list from the selected language, not from the letters alone", () => {
    expect(faceIdsForLanguage("zh")).toEqual([
      "source-han-serif-cn-bold",
      "source-han-serif-cn-regular",
    ]);
    expect(faceIdsForLanguage("zh")).not.toContain("droid-sans-fallback");
    expect(faceIdsForLanguage("zh")).not.toContain("noto-sans-jp-regular");
    expect(faceIdsForLanguage("en")).not.toContain("noto-sans-kr-regular");
    expect(faceIdsForLanguage("en")).not.toContain("source-han-serif-cn-regular");
    expect(faceIdsForLanguage("ja")).toContain("noto-sans-jp-regular");
    expect(faceIdsForLanguage("ko")).toContain("noto-sans-kr-regular");

    const zhKana = shapePosterText("あ", 32, "regular", 0, "zh");
    const jaKana = shapePosterText("あ", 32, "regular", 0, "ja");
    expect(zhKana[0].face?.spec.id).toBe("source-han-serif-cn-regular");
    expect(jaKana[0].face?.spec.id).toBe("noto-sans-jp-regular");

    const koHangul = shapePosterText("한", 32, "regular", 0, "ko");
    expect(koHangul[0].face?.spec.id).toBe("noto-sans-kr-regular");
    expect(() => shapePosterText("한", 32, "regular", 0, "en")).toThrow("caption_glyphs_missing");
    expect(() => shapePosterText("한", 32, "regular", 0, "zh")).toThrow("caption_glyphs_missing");
  });

  it("draws mixed Chinese and Latin with real glyphs", () => {
    const shaped = shapePosterText("AB磨", 48, "bold", 0, "zh");
    expect(shaped.map((glyph) => glyph.face?.spec.id)).toEqual([
      "source-han-serif-cn-bold",
      "source-han-serif-cn-bold",
      "source-han-serif-cn-bold",
    ]);
    expect(shaped.every((glyph) => glyph.face && glyph.width > 0)).toBe(true);
  });
});

describe("poster layout", () => {
  it("folds an empty dek instead of reserving its gap", async () => {
    const image = await frame(480, 480, null, { r: 246, g: 244, b: 240 });
    const copy = { series: "", title: "瓶", dek: "开盖可用", tags: [{ en: "GLASS", cn: "玻璃" }] };
    const withDek = await composePoster(image, job(copy, "B"));
    const withoutDek = await composePoster(image, job({ ...copy, dek: "" }, "B"));
    expect(withDek?.stack.dekTop).not.toBeNull();
    expect(withoutDek?.stack.dekTop).toBeNull();
    expect(withDek?.stack.dekTop).not.toBeNull();
    expect(withoutDek?.stack.titleTop).toBe(withDek?.stack.titleTop);
    expect(withoutDek?.painted.some((line) => line.role === "dek")).toBe(false);
    expect(withDek?.painted.some((line) => line.role === "dek")).toBe(true);
  });

  it("puts type in the quiet part of the photo when the product blocks the top", async () => {
    const image = await frame(360, 480, {
      left: 30,
      top: 8,
      width: 300,
      height: 150,
      color: { r: 180, g: 40, b: 40 },
    }, { r: 22, g: 18, b: 16 });
    const result = await composePoster(image, job({
      series: "",
      title: "瓶",
      dek: "",
      tags: [],
    }, "A"));
    expect(result?.placement).toBe("inscene");
    expect(result?.template).toBe("A");
    expect(result?.fallback).toBeNull();
    expect(result?.bandHeight).toBe(0);
    expect(result?.canvas).toEqual({ width: 360, height: 480 });
    expect(result?.photo).toEqual({ left: 0, top: 0, width: 360, height: 480 });
    expect(result?.masthead).toBe(0);
    const { data, info } = await sharp(result!.buffer).raw().toBuffer({ resolveWithObject: true });
    let red = 0;
    for (let i = 0; i < data.length; i += info.channels) {
      if (data[i] > 150 && data[i + 2] < 80) red += 1;
    }
    expect(red).toBeGreaterThan(20);
  });

  it("falls back from A to B when glyph contrast is too low", async () => {
    const image = await frame(360, 480, {
      left: 140,
      top: 220,
      width: 80,
      height: 80,
      color: { r: 180, g: 40, b: 40 },
    }, { r: 125, g: 125, b: 125 });
    const result = await composePoster(image, job({ ...COPY, tags: [], dek: "" }, "A"));
    expect(result?.placement).toBe("inscene");
    expect(result?.bandHeight).toBe(0);
    expect(result?.canvas).toEqual({ width: 360, height: 480 });
    expect(result?.photo).toEqual({ left: 0, top: 0, width: 360, height: 480 });
    expect(result?.masthead).toBe(0);
  });

  it("letters a flat field in the photo and leaves empty layers out", async () => {
    const image = await frame(480, 480, null, { r: 90, g: 70, b: 50 });
    const full = await composePoster(image, job(COPY, "C", "zh", "material"));
    const titleOnly = await composePoster(image, job({
      series: "",
      title: "乳白开片釉",
      dek: "",
      tags: [],
    }, "C", "zh", "material"));
    expect(full?.canvas).toEqual({ width: 480, height: 480 });
    expect(titleOnly?.canvas).toEqual({ width: 480, height: 480 });
    expect(full?.placement).toBe("inscene");
    expect(full?.bandHeight).toBe(0);
    expect(full?.plinthHeight).toBe(0);
    expect(titleOnly?.plinthHeight).toBe(0);
    expect(titleOnly?.stack.dekTop).toBeNull();
    expect(titleOnly?.stack.tagTop).toBeNull();
  });

  it("does not paint a missing glyph", async () => {
    const image = await frame(240, 320, null, { r: 255, g: 255, b: 255 });
    await expect(composePoster(image, job({ ...COPY, title: "瓶\uE000" }, "B"))).rejects.toThrow("caption_glyphs_missing");
  });

  it("keeps a 4:3 frame instead of cropping it to 3:4", async () => {
    const image = await frame(480, 360, {
      left: 280,
      top: 40,
      width: 160,
      height: 280,
      color: { r: 180, g: 40, b: 40 },
    }, { r: 22, g: 18, b: 16 });
    const result = await composePoster(image, job(COPY, "A"));
    expect(result?.canvas).toEqual({ width: 480, height: 360 });
    const meta = await sharp(result!.buffer).metadata();
    expect(meta.width).toBe(480);
    expect(meta.height).toBe(360);
  });

  it("keeps portrait, landscape, and square posters on the source frame", async () => {
    const portrait = await frame(192, 256, null, { r: 22, g: 18, b: 16 });
    const landscape = await frame(256, 192, null, { r: 22, g: 18, b: 16 });
    const square = await frame(240, 240, null, { r: 22, g: 18, b: 16 });
    const cases = [
      [portrait, { width: 192, height: 256 }, "B"],
      [landscape, { width: 256, height: 192 }, "B"],
      [square, { width: 240, height: 240 }, "B"],
      [portrait, { width: 192, height: 256 }, "C"],
      [square, { width: 240, height: 240 }, "C"],
    ] as const;
    for (const [image, size, template] of cases) {
      const result = await composePoster(image, job(COPY, template));
      expect(result?.canvas).toEqual(size);
      const meta = await sharp(result!.buffer).metadata();
      expect(meta.width).toBe(size.width);
      expect(meta.height).toBe(size.height);
    }
    const squareB = await composePoster(square, job(COPY, "B"));
    expect(squareB?.photo).toEqual({ left: 0, top: 0, width: 240, height: 240 });
    expect(squareB?.masthead).toBe(0);
    expect(squareB?.canvas.width).toBe(squareB?.canvas.height);
    const portraitB = await composePoster(portrait, job(COPY, "B"));
    expect(portraitB?.photo).toEqual({ left: 0, top: 0, width: 192, height: 256 });
    expect(portraitB?.masthead).toBe(0);
    expect(portraitB?.canvas).toEqual({ width: 192, height: 256 });
  });
});

describe("poster workbench copy", () => {
  it("has Chinese and English strings for the new controls", () => {
    const zh = createT(getMessages("zh"));
    const en = createT(getMessages("en"));
    for (const key of [
      "studio.poster.toggle",
      "studio.poster.offHint",
      "studio.poster.onHint",
      "studio.poster.scope",
      "studio.poster.emptyHint",
      "studio.poster.fieldTitle",
      "studio.poster.reapply",
      "studio.poster.templateA",
      "studio.poster.templateB",
      "studio.poster.templateC",
      "studio.poster.missingGlyph",
    ]) {
      expect(zh(key), key).not.toBe(key);
      expect(en(key), key).not.toBe(key);
      expect(zh(key)).not.toBe(en(key));
    }
    expect(zh("studio.poster.toggle")).toBe("详情图加文字");
    expect(en("studio.poster.toggle")).toBe("Add text to detail images");
    expect(zh("studio.poster.tagEn")).toBe("主行");
    expect(zh("studio.poster.tagCn")).toBe("副行");
    expect(en("studio.poster.tagEn")).toBe("Main line");
    expect(zh("studio.poster.tagEn")).not.toBe("英文");
    expect(zh("studio.poster.offHint")).toContain("都不加文字");
    expect(zh("studio.poster.offHint")).not.toContain("仍带");
    expect(zh("studio.poster.onHint")).toContain("不再另存");
    expect(zh("studio.poster.onHint")).toContain("使用场景");
    expect(zh("studio.poster.emptyHint")).toContain("目标语种");
    expect(zh("studio.poster.scope")).toContain("留白");
    expect(zh("studio.poster.scope")).toContain("侧栏");
    expect(en("studio.poster.onHint").toLowerCase()).toContain("no extra image");
    expect(en("studio.poster.emptyHint").toLowerCase()).toContain("target language");
    expect(zh("studio.poster.reapply")).toContain("详情图");
  });
});
