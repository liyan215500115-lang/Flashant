import { describe, expect, it } from "vitest";
import sharp from "sharp";
import {
  layersFromPosterFields,
  qualifySellingPointLayers,
  resolveSellingPointLanguage,
  sellingPointInstruction,
  splitSellingTitle,
  SELLING_POINT_COPY_UNQUALIFIED,
} from "@/lib/generate/selling-point-copy";
import { CAPTION_GLYPHS_MISSING } from "@/lib/generate/selling-point-font";
import { renderSellingPointPlate } from "@/lib/generate/selling-point-plate";

const SLIPPERS = {
  series: "开口拖鞋 · 绳纹包边",
  title1: "宽条纹鞋面，",
  title2: "开口直接套入。",
  dek: "细织鞋床，绳纹包边。",
  points: [
    { main: "宽幅鞋面", sub: "竖向织纹" },
    { main: "编织鞋床", sub: "细密纹理" },
    { main: "绳纹包边", sub: "绕过鞋沿" },
  ],
} as const;

describe("selling-point copy", () => {
  it("keeps both title lines instead of stopping at a comma", () => {
    expect(splitSellingTitle("宽条纹鞋面，开口直接套入。")).toEqual(["宽条纹鞋面，", "开口直接套入。"]);
    expect(splitSellingTitle("亮面圆角盒身，合盖随身收纳。")[1]).toBe("合盖随身收纳。");
  });

  it("uses poster fields only when all four layers are filled", () => {
    expect(layersFromPosterFields({
      enabled: false,
      copy: {
        series: SLIPPERS.series,
        title: `${SLIPPERS.title1}\n${SLIPPERS.title2}`,
        dek: SLIPPERS.dek,
        tags: SLIPPERS.points.map((point) => ({ en: point.main, cn: point.sub })),
      },
    })).toMatchObject({ title1: SLIPPERS.title1, title2: SLIPPERS.title2 });
    expect(layersFromPosterFields({
      copy: { series: "HOME", title: "只有一行", dek: "下一行", tags: [{ en: "词", cn: "小字" }] },
    })).toBeNull();
  });

  it("rejects vision copy that is only a name, a color, or a claim", () => {
    expect(qualifySellingPointLayers({ ...SLIPPERS, points: [...SLIPPERS.points] }, "棉拖鞋")).toBeTruthy();
    expect(qualifySellingPointLayers({ ...SLIPPERS, title1: "棉拖鞋" }, "棉拖鞋")).toBeNull();
    expect(qualifySellingPointLayers({ ...SLIPPERS, dek: "浅色外观" }, "")).toBeNull();
    expect(qualifySellingPointLayers({ ...SLIPPERS, title2: "保湿 8 小时" }, "")).toBeNull();
    expect(qualifySellingPointLayers({ ...SLIPPERS, points: [...SLIPPERS.points] }, "棉拖鞋", "zh")).toBeTruthy();
    expect(qualifySellingPointLayers({ ...SLIPPERS, points: [...SLIPPERS.points] }, "棉拖鞋", "en")).toBeNull();
    expect(qualifySellingPointLayers({
      title1: "幅広の縞模様",
      title2: "履き口からそのまま",
      dek: "織りの中敷き",
      points: [
        { main: "幅広の甲", sub: "縦の織り" },
        { main: "織りの床", sub: "細かい目" },
        { main: "縁の縄目", sub: "底を囲む" },
      ],
    }, "スリッパ", "ja")).toBeTruthy();
    expect(qualifySellingPointLayers({
      title1: "幅広の縞模様",
      title2: "履き口からそのまま",
      dek: "織りの中敷き",
      points: [
        { main: "幅広の甲", sub: "縦の織り" },
        { main: "織りの床", sub: "細かい目" },
        { main: "縁の縄目", sub: "底を囲む" },
      ],
    }, "スリッパ", "en")).toBeNull();
    expect(qualifySellingPointLayers({
      title1: "Wide knit strap",
      title2: "Step straight in",
      dek: "Woven footbed",
      points: [
        { main: "Wide strap", sub: "Vertical knit" },
        { main: "Woven bed", sub: "Fine texture" },
        { main: "Cord edge", sub: "Around the sole" },
      ],
    }, "slippers", "en")).toBeTruthy();
    expect(SELLING_POINT_COPY_UNQUALIFIED).not.toMatch(/poster|叠加海报/);
  });

  it("uses the chosen target language, then the interface language, then English", () => {
    expect(resolveSellingPointLanguage({ targetLanguage: "de", interfaceLanguage: "zh" })).toBe("de");
    expect(resolveSellingPointLanguage({ targetLanguage: "pt-BR" })).toBe("pt-BR");
    expect(resolveSellingPointLanguage({ targetLanguage: "ja", interfaceLanguage: "en" })).toBe("ja");
    expect(resolveSellingPointLanguage({ interfaceLanguage: "ar" })).toBe("ar");
    expect(resolveSellingPointLanguage({ interfaceLanguage: "ko" })).toBe("ko");
    expect(resolveSellingPointLanguage({})).toBe("en");
    expect(resolveSellingPointLanguage({ targetLanguage: "棉拖鞋", interfaceLanguage: "" })).toBe("en");
    const instruction = sellingPointInstruction({
      language: "de",
      productTitle: "棉拖鞋",
      basis: "细织鞋床",
    });
    expect(instruction).toContain("German");
    expect(instruction).not.toContain("Write every layer in Chinese");
  });
});

describe("selling-point plate", () => {
  it("draws both title lines and three bottom points on one left edge", async () => {
    const image = await sharp({
      create: { width: 1024, height: 1024, channels: 3, background: { r: 255, g: 255, b: 255 } },
    }).png().toBuffer();
    const plate = await renderSellingPointPlate(image, { ...SLIPPERS, points: [...SLIPPERS.points] });
    const byRole = Object.fromEntries(plate.lines.map((line) => [line.role, line]));
    expect(plate.ink).toBe("dark");
    expect(byRole.title1.text).toBe("宽条纹鞋面，");
    expect(byRole.title2.text).toBe("开口直接套入。");
    expect(byRole.dek.text).toContain("细织鞋床");
    expect(["point0", "point1", "point2"].map((role) => byRole[role].text)).toEqual(["宽幅鞋面", "编织鞋床", "绳纹包边"]);
    const lefts = ["series", "title1", "title2", "dek"].map((role) => byRole[role].box.x0);
    expect(Math.max(...lefts) - Math.min(...lefts)).toBeLessThanOrEqual(2);
    expect(byRole.title2.box.y0).toBeGreaterThan(byRole.title1.box.y1);
    expect(byRole.point0.box.y0).toBeGreaterThan(byRole.dek.box.y1 + 200);
    expect(byRole.point1.box.x0).toBeGreaterThan(byRole.point0.box.x1);
    expect(byRole.point2.box.x0).toBeGreaterThan(byRole.point1.box.x1);
    const meta = await sharp(plate.buffer).metadata();
    expect(meta.width).toBe(1024);
    expect(meta.height).toBe(1024);
  });

  it("keeps 盖, 横, and 缝 contours instead of dropping strokes", async () => {
    const image = await sharp({
      create: { width: 1024, height: 1024, channels: 3, background: { r: 255, g: 255, b: 255 } },
    }).png().toBuffer();
    const plate = await renderSellingPointPlate(image, {
      series: "亮面充电盒 · 合盖收纳",
      title1: "亮面圆角盒身，",
      title2: "合盖随身收纳。",
      dek: "盖面一道横槽，缝间一颗小圆点。",
      points: [
        { main: "亮面盒盖", sub: "珠光白壳" },
        { main: "横向细缝", sub: "盖身相接" },
        { main: "圆角盒身", sub: "四角收圆" },
      ],
    });
    const byRole = Object.fromEntries(plate.lines.map((line) => [line.role, line]));
    expect(byRole.title2.text).toBe("合盖随身收纳。");
    expect(byRole.dek.text).toContain("横");
    expect(byRole.dek.text).toContain("缝");
    const { data, info } = await sharp(plate.buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const darkIn = (box: { x0: number; y0: number; x1: number; y1: number }, x: number, y: number) => {
      if (x < box.x0 || x >= box.x1 || y < box.y0 || y >= box.y1) return 0;
      const i = (y * info.width + x) * info.channels;
      return (data[i] + data[i + 1] + data[i + 2]) / 3 < 140 ? 1 : 0;
    };
    const title = byRole.title2.box;
    let thinnest = Number.POSITIVE_INFINITY;
    for (let x = title.x0; x + 16 <= title.x1; x += 1) {
      let count = 0;
      for (let dx = 0; dx < 16; dx += 1) {
        for (let y = title.y0; y < title.y1; y += 1) count += darkIn(title, x + dx, y);
      }
      thinnest = Math.min(thinnest, count);
    }
    expect(thinnest).toBeGreaterThan(40);
    const dek = byRole.dek.box;
    let dekInk = 0;
    for (let y = dek.y0; y < dek.y1; y += 1) {
      for (let x = dek.x0; x < dek.x1; x += 1) dekInk += darkIn(dek, x, y);
    }
    expect(dekInk).toBeGreaterThan(500);
  });

  it("draws German, French, Spanish, Japanese, Korean, and Arabic", async () => {
    const image = await sharp({
      create: { width: 1024, height: 1024, channels: 3, background: { r: 255, g: 255, b: 255 } },
    }).png().toBuffer();
    const samples = [
      ["de", "Breites Band", "Direkt hinein.", "Gewebtes Bett."],
      ["fr", "Bride large", "Entrée directe.", "Lit tissé."],
      ["es", "Tira ancha", "Entrada directa.", "Lecho tejido."],
      ["ja", "幅広の紐", "そのまま入る。", "織りの床。"],
      ["ko", "넓은 끈", "바로 신는다.", "짠 깔창."],
    ] as const;
    for (const [language, title1, title2, dek] of samples) {
      const plate = await renderSellingPointPlate(image, {
        series: title1,
        title1,
        title2,
        dek,
        points: [
          { main: title1, sub: dek },
          { main: title2, sub: title1 },
          { main: dek, sub: title2 },
        ],
      }, language);
      const byRole = Object.fromEntries(plate.lines.map((line) => [line.role, line]));
      expect(byRole.title1.text, language).toBe(title1);
      expect(byRole.title1.box.x1, language).toBeGreaterThan(byRole.title1.box.x0 + 20);
      expect(byRole.title2.box.y0, language).toBeGreaterThan(byRole.title1.box.y1);
      expect(plate.buffer.length, language).toBeGreaterThan(1000);
    }
  }, 30000);

  it("keeps a visible gap between long Latin bottom columns", async () => {
    const image = await sharp({
      create: { width: 1024, height: 1024, channels: 3, background: { r: 255, g: 255, b: 255 } },
    }).png().toBuffer();
    const samples = {
      fr: [
        { main: "Semelle tissée", sub: "Texture fine" },
        { main: "Bride large", sub: "Bande verticale" },
        { main: "Bordure cordée", sub: "Autour du bord" },
      ],
      es: [
        { main: "Plantilla tejida", sub: "Textura fina" },
        { main: "Tira ancha", sub: "Tejido vertical" },
        { main: "Borde de cordón", sub: "Alrededor" },
      ],
      "pt-BR": [
        { main: "Palmilha tecida", sub: "Textura fina" },
        { main: "Tira larga", sub: "Trama vertical" },
        { main: "Borda de corda", sub: "Em volta" },
      ],
      de: [
        { main: "Gewebte Sohle", sub: "Feine Struktur" },
        { main: "Breites Band", sub: "Senkrechtes Gewebe" },
        { main: "Kordelkante", sub: "Um den Rand" },
      ],
      it: [
        { main: "Suola tessuta", sub: "Trama fine" },
        { main: "Fascia larga", sub: "Tessuto verticale" },
        { main: "Bordo in corda", sub: "Intorno al bordo" },
      ],
    } as const;
    for (const [language, points] of Object.entries(samples)) {
      const plate = await renderSellingPointPlate(image, {
        series: "Series",
        title1: "Wide strap,",
        title2: "Step in.",
        dek: "Woven bed.",
        points: [...points],
      }, language as keyof typeof samples);
      const byRole = Object.fromEntries(plate.lines.map((line) => [line.role, line]));
      for (const role of ["point", "point"] as const) {
        void role;
      }
      for (const suffix of ["", "sub"] as const) {
        const boxes = [0, 1, 2].map((index) => byRole[`point${index}${suffix}`].box);
        expect(boxes[1].x0 - boxes[0].x1, `${language} ${suffix || "main"}`).toBeGreaterThanOrEqual(16);
        expect(boxes[2].x0 - boxes[1].x1, `${language} ${suffix || "main"}`).toBeGreaterThanOrEqual(16);
      }
      expect(byRole.title1.box.x1, language).toBeLessThan(1024 * 0.62);
      expect(byRole.title2.box.x1, language).toBeLessThan(1024 * 0.62);
    }
  }, 60000);

  it("shrinks a long title so it stays in the empty band", async () => {
    const image = await sharp({
      create: { width: 1024, height: 1024, channels: 3, background: { r: 255, g: 255, b: 255 } },
    }).png().toBuffer();
    const plate = await renderSellingPointPlate(image, {
      series: "Pantoufle ouverte",
      title1: "Une semelle tissée très large pour la maison",
      title2: "Enfilage direct sans couvrir le produit",
      dek: "Bordure cordée tout autour de la semelle.",
      points: [
        { main: "Semelle", sub: "Tissée" },
        { main: "Bride", sub: "Large" },
        { main: "Bord", sub: "Cordé" },
      ],
    }, "fr");
    const byRole = Object.fromEntries(plate.lines.map((line) => [line.role, line]));
    expect(byRole.title1.box.x1).toBeLessThan(1024 * 0.62);
    expect(byRole.title2.box.x1).toBeLessThan(1024 * 0.62);
    expect(byRole.title1.box.x0).toBeLessThan(80);
    expect(byRole.title2.box.y0).toBeGreaterThan(byRole.title1.box.y0);
  });

  it("lays Arabic out from the right and shares that edge", async () => {
    const image = await sharp({
      create: { width: 1024, height: 1024, channels: 3, background: { r: 255, g: 255, b: 255 } },
    }).png().toBuffer();
    const plate = await renderSellingPointPlate(image, {
      series: "نعل",
      title1: "شريط عريض",
      title2: "دخول مباشر",
      dek: "نسيج ناعم",
      points: [
        { main: "شريط", sub: "نسيج" },
        { main: "نعل", sub: "ناعم" },
        { main: "حافة", sub: "ملفوف" },
      ],
    }, "ar");
    const byRole = Object.fromEntries(plate.lines.map((line) => [line.role, line]));
    const rights = ["series", "title1", "title2", "dek"].map((role) => byRole[role].box.x1);
    expect(Math.max(...rights) - Math.min(...rights)).toBeLessThanOrEqual(2);
    expect(Math.min(...rights)).toBeGreaterThan(900);
    expect(byRole.title1.box.x0).toBeLessThan(byRole.title1.box.x1 - 40);
  });

  it("does not succeed when a glyph is missing", async () => {
    const image = await sharp({
      create: { width: 256, height: 256, channels: 3, background: { r: 255, g: 255, b: 255 } },
    }).png().toBuffer();
    await expect(renderSellingPointPlate(image, {
      series: "Wide",
      title1: "Missing \uE000",
      title2: "Still missing",
      dek: "No glyph",
      points: [
        { main: "One", sub: "Two" },
        { main: "Three", sub: "Four" },
        { main: "Five", sub: "Six" },
      ],
    }, "en")).rejects.toThrow(CAPTION_GLYPHS_MISSING);
  });

  it("uses light type on a dark ground", async () => {
    const image = await sharp({
      create: { width: 640, height: 640, channels: 3, background: { r: 22, g: 18, b: 16 } },
    }).png().toBuffer();
    const plate = await renderSellingPointPlate(image, { ...SLIPPERS, points: [...SLIPPERS.points] });
    expect(plate.ink).toBe("light");
    const { data, info } = await sharp(plate.buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let light = 0;
    for (let i = 0; i < data.length; i += info.channels) {
      if (data[i] > 200 && data[i + 1] > 190 && data[i + 2] > 180) light += 1;
    }
    expect(light).toBeGreaterThan(40);
  });
});
