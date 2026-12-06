import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { createT, getMessages } from "@/lib/messages";
import { bandRatio, composePoster, layoutCompactBand, MAX_BAND_FRAC } from "@/lib/poster/compose";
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
    expect(parsePosterJob({ enabled: true, copy: { dek: "only a dek", tags: [{ en: "TAG", cn: "" }] } })).toBeNull();
    expect(parsePosterJob({ enabled: true, market: "en", copy: { title: "Hello" } })?.copy).toEqual({
      series: "",
      title: "Hello",
      dek: "",
      tags: [],
    });
    expect(posterCopyLines({ title: "Hello", series: "" })).toEqual(["Hello"]);
  });

  it("keeps lifestyle shots out of v1", () => {
    for (const shot of ["lifestyle", "in_use", "scene_atmosphere", "brand_story", "gift_accessory"]) {
      expect(parsePosterJob({ enabled: true, copy: { title: "Hello" } }, shot), shot).toBeNull();
    }
    expect(parsePosterJob({ enabled: true, copy: { title: "Hello" } }, "detail")?.shotKey).toBe("detail");
    expect(parsePosterJob({ enabled: true, copy: { title: "Hello" } }, "selling_points")?.shotKey).toBe("selling_points");
  });
});

describe("poster languages", () => {
  it("chooses a face list from the selected language, not from the letters alone", () => {
    expect(faceIdsForLanguage("zh")).toContain("droid-sans-fallback");
    expect(faceIdsForLanguage("zh")).not.toContain("noto-sans-jp-regular");
    expect(faceIdsForLanguage("en")).not.toContain("noto-sans-kr-regular");
    expect(faceIdsForLanguage("ja")).toContain("noto-sans-jp-regular");
    expect(faceIdsForLanguage("ko")).toContain("noto-sans-kr-regular");

    const zhKana = shapePosterText("あ", 32, "regular", 0, "zh");
    const jaKana = shapePosterText("あ", 32, "regular", 0, "ja");
    expect(zhKana[0].face?.spec.id).toBe("droid-sans-fallback");
    expect(jaKana[0].face?.spec.id).toBe("noto-sans-jp-regular");

    const koHangul = shapePosterText("한", 32, "regular", 0, "ko");
    expect(koHangul[0].face?.spec.id).toBe("noto-sans-kr-regular");
    expect(() => shapePosterText("한", 32, "regular", 0, "en")).toThrow("caption_glyphs_missing");
    expect(() => shapePosterText("한", 32, "regular", 0, "zh")).toThrow("caption_glyphs_missing");
  });

  it("draws mixed Chinese and Latin with real glyphs", () => {
    const shaped = shapePosterText("AB磨", 48, "bold", 0, "zh");
    expect(shaped.map((glyph) => glyph.face?.spec.id)).toEqual([
      "noto-sans-bold",
      "noto-sans-bold",
      "droid-sans-fallback",
    ]);
    expect(shaped.every((glyph) => glyph.face && glyph.width > 0)).toBe(true);
  });
});

describe("poster layout", () => {
  it("folds an empty dek instead of reserving its gap", async () => {
    const copy: PosterCopy = {
      series: "",
      title: "柔软舒适",
      dek: "居家必备",
      tags: [{ en: "HOME", cn: "必备" }],
    };
    const image = await frame(768, 1024, null, { r: 248, g: 248, b: 248 });
    const withDek = await composePoster(image, job(copy, "B"));
    const withoutDek = await composePoster(image, job({ ...copy, dek: "" }, "B"));
    const withLayout = layoutCompactBand(copy, 768, 1024);
    const withoutLayout = layoutCompactBand({ ...copy, dek: "" }, 768, 1024);
    expect(withDek?.stack.dekTop).toBe(withLayout.dekTop);
    expect(withDek?.stack.dekTop).not.toBeNull();
    expect(withoutDek?.stack.dekTop).toBeNull();
    expect(withDek?.stack.tagTop).not.toBeNull();
    expect(withoutDek?.stack.tagTop).not.toBeNull();
    expect(withoutLayout.band).toBeLessThan(withLayout.band);
    expect(withLayout.band).toBe(Math.ceil(withLayout.stackHeight + withLayout.padY * 2));
    expect(withoutLayout.band).toBe(Math.ceil(withoutLayout.stackHeight + withoutLayout.padY * 2));
    // Removing the dek removes that line and the gap under it, not a reserved floor.
    expect(withLayout.stackHeight - withoutLayout.stackHeight).toBe(withLayout.dekPx + Math.max(1, Math.round((12 * 768) / 1200)));
    expect(withLayout.titleTop).toBe(withLayout.originY + withLayout.padY);
    expect(withoutLayout.titleTop).toBe(withoutLayout.originY + withoutLayout.padY);
  });

  it("falls back from A to B when type would hit the product", async () => {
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
    expect(result?.template).toBe("B");
    expect(result?.fallback).toBe("collision");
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
    expect(result?.template).toBe("B");
    expect(result?.fallback).toBe("contrast");
    expect(result?.canvas).toEqual({ width: 360, height: 480 });
    expect(result?.photo).toEqual({ left: 0, top: 0, width: 360, height: 480 });
    expect(result?.masthead).toBe(0);
  });

  it("shrinks the C plinth when only the title remains", async () => {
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
    expect(full?.plinthHeight).toBeGreaterThan(titleOnly?.plinthHeight ?? 0);
    const cap = Math.round(480 * MAX_BAND_FRAC.square);
    expect(titleOnly?.plinthHeight ?? 0).toBeLessThanOrEqual(cap);
    expect(full?.plinthHeight ?? 0).toBeLessThanOrEqual(cap);
    expect(titleOnly?.plinthHeight ?? 0).toBeLessThan(Math.round(480 * 0.25));
    expect(full?.plinthHeight ?? 0).toBeLessThan(Math.round(480 * 0.45));
    const laid = layoutCompactBand({
      series: "",
      title: "乳白开片釉",
      dek: "",
      tags: [],
    }, 480, 480, "zh", "C");
    expect(titleOnly?.plinthHeight).toBe(laid.band);
    expect(laid.band).toBe(Math.ceil(laid.stackHeight + laid.padY * 2));
    expect(laid.band).not.toBe(Math.round(480 * 0.36));
    expect(titleOnly?.stack.dekTop).toBeNull();
    expect(titleOnly?.stack.tagTop).toBeNull();
    expect(titleOnly?.stack.titleTop).toBe(laid.originY + laid.padY);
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
      "studio.poster.language",
      "studio.poster.languageHint",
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
    expect(zh("studio.poster.languageHint")).toContain("不会");
    expect(en("studio.poster.languageHint").toLowerCase()).toContain("does not");
    expect(zh("studio.poster.langJa")).toBe("日本語");
    expect(zh("studio.poster.langKo")).toBe("한국어");
    expect(zh("studio.poster.squareHint")).toBe("方图字台较矮，建议精简字段");
    expect(en("studio.poster.squareHint").toLowerCase()).toContain("square");
    expect(zh("studio.poster.squareHint")).not.toBe(en("studio.poster.squareHint"));
  });
});

describe("compact type band", () => {
  const short = (title: string, dek: string): PosterCopy => ({ series: "", title, dek, tags: [] });
  const earbuds = short("顶级音质", "超绝享受");
  const slippers = short("柔软舒适", "居家必备");
  const earbudsLong: PosterCopy = {
    series: "AURA POD  无线充盒",
    title: "半开充盒，珠光白壳可开。",
    dek: "顶盖折线清晰可辨。",
    tags: [
      { en: "CASE", cn: "白壳" },
      { en: "LED", cn: "指示灯" },
    ],
  };
  const slippersLong: PosterCopy = {
    series: "SOFT STEP  居家拖鞋",
    title: "麻编鞋面，条纹宽袢回弹。",
    dek: "脚床蜂巢织纹可穿。",
    tags: [
      { en: "WEAVE", cn: "麻编" },
      { en: "STRAP", cn: "宽袢" },
    ],
  };

  function expectContentBand(copy: PosterCopy, width: number, height: number, band: number, ratio: keyof typeof MAX_BAND_FRAC) {
    const laid = layoutCompactBand(copy, width, height);
    expect(laid.canvas).toEqual({ width, height });
    expect(laid.ratio).toBe(ratio);
    expect(laid.maxBandFrac).toBe(MAX_BAND_FRAC[ratio]);
    expect(laid.maxBand).toBe(Math.round(height * MAX_BAND_FRAC[ratio]));
    expect(laid.band).toBe(band);
    expect(laid.band).toBe(Math.min(laid.maxBand, Math.ceil(laid.stackHeight + laid.padY * 2)));
    expect(laid.originY).toBe(height - band);
    expect(laid.band).not.toBe(Math.round(height * 0.36));
    expect(laid.band).toBeLessThan(Math.round(height * 0.45));
    expect(laid.band / height).toBeLessThanOrEqual(MAX_BAND_FRAC[ratio] + 1e-9);
    if (!copy.series) expect(laid.titleTop).toBe(laid.originY + laid.padY);
    return laid;
  }

  it("classifies the four frames", () => {
    expect(bandRatio(1024, 1024)).toBe("square");
    expect(bandRatio(768, 1024)).toBe("portrait_34");
    expect(bandRatio(1024, 768)).toBe("landscape_43");
    expect(bandRatio(576, 1024)).toBe("portrait_916");
    expect(MAX_BAND_FRAC).toEqual({ square: 0.18, portrait_34: 0.2, landscape_43: 0.27, portrait_916: 0.15 });
  });

  it("sizes short copy to the stack instead of a 36% floor", () => {
    const square = expectContentBand(earbuds, 1024, 1024, 145, "square");
    expect(square.plate).toBe("#E8E0D4");
    expect(square.padX).toBe(56);
    expect(square.padY).toBe(31);
    expect(square.titleAt1200).toBe(56);
    expect(square.titlePx).toBe(48);
    expect(square.dekPx).toBe(22);
    expect(square.originY).toBe(879);
    expect(Math.round((square.band / 1024) * 10000) / 100).toBe(14.16);

    const portrait = expectContentBand(slippers, 768, 1024, 118, "portrait_34");
    expect(portrait.padX).toBe(42);
    expect(portrait.padY).toBe(23);
    expect(portrait.titleAt1200).toBe(72);
    expect(portrait.titlePx).toBe(46);
    expect(portrait.dekPx).toBe(17);
    expect(portrait.originY).toBe(906);
    expect(Math.round((portrait.band / 1024) * 10000) / 100).toBe(11.52);

    const landscape = expectContentBand(earbuds, 1024, 768, 113, "landscape_43");
    expect(landscape.originY).toBe(655);
    expect(Math.round((landscape.band / 768) * 10000) / 100).toBe(14.71);
    expect(landscape.band).toBeLessThan(Math.round(768 * 0.27));

    const story = expectContentBand(slippers, 576, 1024, 84, "portrait_916");
    expect(story.originY).toBe(940);
    expect(Math.round((story.band / 1024) * 1000) / 10).toBe(8.2);
    expect(story.band).toBeLessThan(Math.round(1024 * 0.15));
  });

  it("does not center a title-only line inside a tall band", () => {
    const laid = expectContentBand(short("顶级音质", ""), 1024, 1024, 120, "square");
    expect(laid.dekTop).toBeNull();
    expect(laid.tagTop).toBeNull();
    expect(laid.titleTop).toBe(935);
    const floor = Math.round(1024 * 0.36);
    const centeredInFloor = (1024 - floor) + Math.round((floor - laid.stackHeight) / 2);
    expect(laid.titleTop).not.toBe(centeredInFloor);
    expect(laid.band).toBeLessThan(floor / 2);
  });

  it("steps the title down and drops layers instead of raising the band to 45%", () => {
    const square = layoutCompactBand(earbudsLong, 1024, 1024);
    expect(square.band).toBe(163);
    expect(square.originY).toBe(861);
    expect(Math.round((square.band / 1024) * 10000) / 100).toBe(15.92);
    expect(square.titleAt1200).toBe(44);
    expect(square.kept.tags).toEqual([]);
    expect(square.kept.series).toBe(earbudsLong.series);
    expect(square.kept.title).toBe(earbudsLong.title);
    expect(square.kept.dek).toBe(earbudsLong.dek);
    expect(square.band).toBeLessThanOrEqual(Math.round(1024 * 0.18));
    expect(square.band).toBeLessThan(Math.round(1024 * 0.36));

    const portrait = layoutCompactBand(slippersLong, 768, 1024);
    expect(portrait.band).toBe(205);
    expect(portrait.originY).toBe(819);
    expect(Math.round((portrait.band / 1024) * 10000) / 100).toBe(20.02);
    expect(portrait.titleAt1200).toBe(56);
    expect(portrait.kept.tags).toEqual(slippersLong.tags);
    expect(portrait.kept.dek).toBe(slippersLong.dek);
    expect(portrait.band).toBe(Math.round(1024 * 0.2));
    expect(portrait.band).toBeLessThan(Math.round(1024 * 0.45));
  });

  it("paints the band on the source frame", async () => {
    const cases = [
      [earbuds, 1024, 1024, 145],
      [slippers, 768, 1024, 118],
      [earbuds, 1024, 768, 113],
      [slippers, 576, 1024, 84],
    ] as const;
    for (const [copy, width, height, band] of cases) {
      const image = await frame(width, height, null, { r: 255, g: 255, b: 255 });
      const result = await composePoster(image, job(copy, "B"));
      expect(result?.canvas).toEqual({ width, height });
      expect(result?.photo).toEqual({ left: 0, top: 0, width, height });
      expect(result?.masthead).toBe(0);
      const meta = await sharp(result!.buffer).metadata();
      expect(meta.width).toBe(width);
      expect(meta.height).toBe(height);
      const { data, info } = await sharp(result!.buffer).removeAlpha().raw().toBuffer({ resolveWithObject: true });
      let painted = 0;
      for (let y = info.height - 1; y >= 0; y -= 1) {
        const i = (y * info.width + (info.width - 3)) * info.channels;
        const plate = Math.abs(data[i] - 232) <= 2 && Math.abs(data[i + 1] - 224) <= 2 && Math.abs(data[i + 2] - 212) <= 2;
        if (!plate) break;
        painted += 1;
      }
      expect(painted).toBe(band);
      expect(result?.stack.titleTop).toBe(layoutCompactBand(copy, width, height).titleTop);
    }
  });

  it("keeps a dark plate on a dark photo and still caps the band", async () => {
    const image = await frame(320, 320, null, { r: 20, g: 18, b: 16 });
    const result = await composePoster(image, job(earbuds, "B"));
    const laid = layoutCompactBand(earbuds, 320, 320);
    expect(result?.canvas).toEqual({ width: 320, height: 320 });
    expect(laid.band).toBeLessThanOrEqual(Math.round(320 * 0.18));
    expect(laid.band).not.toBe(Math.round(320 * 0.36));
    const { data, info } = await sharp(result!.buffer).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const i = ((info.height - 2) * info.width + (info.width - 3)) * info.channels;
    expect([data[i], data[i + 1], data[i + 2]]).toEqual([0x20, 0x1b, 0x16]);
  });
});
