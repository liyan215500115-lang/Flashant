import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { MAX_BAND_FRAC, layoutCompactBand } from "@/lib/poster/compact-band";
import { composePoster } from "@/lib/poster/compose";
import { parsePosterJob, type PosterCopy } from "@/lib/poster/copy";
import { measurePosterText } from "@/lib/poster/fonts";
import type { PersonHit } from "@/lib/poster/person-detect";
import { findQuietRects, resolveQuietZoneConfig } from "@/lib/poster/quiet-zone";
import { shortenToComplete } from "@/lib/poster/typography";

const SHORT: PosterCopy = { series: "", title: "顶级音质", dek: "超绝享受", tags: [] };

function job(copy: PosterCopy, shotKey?: string) {
  return { template: "auto" as const, market: "zh" as const, copy, shotKey };
}

async function flat(width: number, height: number, color: { r: number; g: number; b: number }) {
  return sharp({ create: { width, height, channels: 3, background: color } }).png().toBuffer();
}

async function checker(width: number, height: number) {
  const data = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const on = ((x >> 3) ^ (y >> 3)) & 1;
      const i = (y * width + x) * 3;
      const value = on ? 24 : 230;
      data[i] = value;
      data[i + 1] = value;
      data[i + 2] = value;
    }
  }
  return sharp(data, { raw: { width, height, channels: 3 } }).png().toBuffer();
}

function nobody(): Promise<PersonHit> {
  return Promise.resolve({ present: false, boxes: [], detector: "ssdlite" });
}

function someone(width: number, height: number): Promise<PersonHit> {
  return Promise.resolve({
    present: true,
    boxes: [{ left: 0, top: 0, right: width, bottom: height, part: "body" }],
    detector: "ssdlite",
  });
}

describe("in-scene decision", () => {
  it("keeps both title lines and all three points, with no bottom band", async () => {
    const image = await flat(640, 640, { r: 246, g: 244, b: 240 });
    const result = await composePoster(image, job({
      series: "COZY SLIPPERS",
      title: "Soft striped upper\nEasy slip-on opening",
      dek: "Fine woven footbed",
      tags: [
        { en: "Wide strap", cn: "Vertical knit" },
        { en: "Woven bed", cn: "Fine texture" },
        { en: "Cord edge", cn: "Around the sole" },
      ],
    }, "lifestyle"));
    expect(result?.placement).toBe("inscene");
    expect(result?.bandHeight).toBe(0);
    const titles = result?.painted.filter((line) => line.role === "title").map((line) => line.text) ?? [];
    expect(titles).toEqual(["Soft striped upper", "Easy slip-on opening"]);
    expect(result?.painted.filter((line) => line.role === "tagEn")).toHaveLength(3);
    expect(result?.painted.map((line) => line.text).join(" ")).not.toContain("AMBER S");
    expect(result?.painted.some((line) => line.text === "Around the sole")).toBe(true);
    expect(result?.painted.some((line) => line.role === "series" || line.text === "COZY SLIPPERS")).toBe(false);
  });

  it("places short type in a quiet frame and keeps the canvas", async () => {
    const image = await flat(320, 320, { r: 246, g: 244, b: 240 });
    const result = await composePoster(image, job(SHORT, "lifestyle"));
    expect(result?.placement).toBe("inscene");
    expect(result?.template).toBe("A");
    expect(result?.bandHeight).toBe(0);
    expect(result?.plinthHeight).toBe(0);
    expect(result?.masthead).toBe(0);
    expect(result?.canvas).toEqual({ width: 320, height: 320 });
    expect(result?.photo).toEqual({ left: 0, top: 0, width: 320, height: 320 });
    const meta = await sharp(result!.buffer).metadata();
    expect(meta.width).toBe(320);
    expect(meta.height).toBe(320);
    expect(result?.painted.map((line) => line.text).join("")).toContain("顶级音质");
  });

  it("puts 核心卖点 type in empty space with light ink on a dark ground and no bottom bar", async () => {
    const image = await flat(640, 640, { r: 22, g: 18, b: 16 });
    const result = await composePoster(image, job({
      series: "HOME",
      title: "柔软鞋面 室内好走",
      dek: "轻便不累脚",
      tags: [
        { en: "SOFT", cn: "柔软" },
        { en: "WARM", cn: "保暖" },
        { en: "LIGHT", cn: "轻便" },
      ],
    }, "selling_points"));
    expect(result?.placement).toBe("inscene");
    expect(result?.bandHeight).toBe(0);
    expect(result?.canvas).toEqual({ width: 640, height: 640 });
    const roles = result?.painted.map((line) => line.role) ?? [];
    expect(roles).not.toContain("series");
    expect(result?.painted.some((line) => line.text === "HOME")).toBe(false);
    expect(roles).toContain("title");
    expect(roles).toContain("dek");
    expect(roles.filter((role) => role === "tagEn")).toHaveLength(3);
    expect((result?.painted.filter((line) => line.role === "title").map((line) => line.text) ?? []).join("")).toContain("柔软鞋面");
    expect((result?.painted.filter((line) => line.role === "title").map((line) => line.text) ?? []).join("")).toContain("室内好走");
    const { data, info } = await sharp(result!.buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let light = 0;
    for (let i = 0; i < data.length; i += info.channels) {
      if (data[i] > 200 && data[i + 1] > 190 && data[i + 2] > 180) light += 1;
    }
    expect(light).toBeGreaterThan(40);
  });

  it("does not fall back to a bottom band for 核心卖点", async () => {
    const image = await checker(320, 320);
    try {
      const result = await composePoster(image, job(SHORT, "selling_points"));
      expect(result?.placement).not.toBe("compact");
      expect(result?.bandHeight ?? 0).toBe(0);
    } catch (error) {
      expect(error).toMatchObject({ message: "poster_overlay_failed" });
    }
  });

  it("does not add a bottom band when no quiet zone qualifies", async () => {
    const image = await checker(320, 320);
    try {
      const result = await composePoster(image, job(SHORT, "scene_atmosphere"));
      expect(result?.placement).not.toBe("compact");
      expect(result?.bandHeight ?? 0).toBe(0);
    } catch (error) {
      expect(error).toMatchObject({ message: "poster_overlay_failed" });
    }
  });

  it("does not use a 36% or 45% band on the compact fallback", () => {
    for (const frac of Object.values(MAX_BAND_FRAC)) {
      expect(frac).toBeLessThan(0.36);
      expect(frac).not.toBe(0.45);
    }
    const square = layoutCompactBand(SHORT, 1024, 1024, "zh");
    const portrait = layoutCompactBand(SHORT, 768, 1024, "zh");
    expect(square?.band).toBe(154);
    expect(square?.titlePx).toBe(58);
    expect(portrait?.band).toBe(121);
    expect(portrait?.titlePx).toBe(49);
    expect((square?.band ?? 1) / 1024).toBeLessThanOrEqual(0.18);
    expect((portrait?.band ?? 1) / 1024).toBeLessThanOrEqual(0.2);
    expect(square?.originY).toBe(1024 - (square?.band ?? 0));
  });

  it("keeps every title character readable when the line crosses skin and hair", async () => {
    const skin = await flat(640, 640, { r: 214, g: 176, b: 148 });
    const hair = await sharp({
      create: { width: 90, height: 140, channels: 3, background: { r: 28, g: 22, b: 18 } },
    }).png().toBuffer();
    const image = await sharp(skin).composite([{ input: hair, left: 130, top: 0 }]).png().toBuffer();
    const result = await composePoster(image, job({
      series: "",
      title: "金色细圈耳饰\n光面弧线清楚",
      dek: "贴耳佩戴，轮廓干净",
      tags: [
        { en: "金色圈面", cn: "光面反光" },
        { en: "细圈轮廓", cn: "弧线清楚" },
        { en: "轻巧耳饰", cn: "贴耳佩戴" },
      ],
    }, "in_use"), { detectPeople: nobody });
    expect(result?.placement).toBe("inscene");
    expect(result?.bandHeight).toBe(0);
    expect(result?.painted.filter((line) => line.role === "title").map((line) => line.text)).toEqual([
      "金色细圈耳饰",
      "光面弧线清楚",
    ]);
    const { data, info } = await sharp(result!.buffer).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const titleTop = Math.floor(result?.stack?.titleTop ?? 20);
    let lightOnHair = 0;
    let darkOnSkin = 0;
    for (let y = titleTop; y < titleTop + 42; y += 1) {
      for (let x = 16; x < 280; x += 1) {
        const i = (y * info.width + x) * info.channels;
        const luma = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
        const onHair = x >= 130 && x < 220;
        if (onHair && luma > 180) lightOnHair += 1;
        if (!onHair && luma < 50) darkOnSkin += 1;
      }
    }
    expect(lightOnHair).toBeGreaterThan(8);
    expect(darkOnSkin).toBeGreaterThan(8);
  });

  it("inks each bottom point from the ground under that point", async () => {
    const light = await flat(640, 640, { r: 214, g: 196, b: 168 });
    const dark = await sharp({
      create: { width: 220, height: 140, channels: 3, background: { r: 72, g: 52, b: 38 } },
    }).png().toBuffer();
    const image = await sharp(light).composite([{ input: dark, left: 0, top: 500 }]).png().toBuffer();
    const result = await composePoster(image, job({
      series: "",
      title: "金色细圈耳饰\n光面弧线清楚",
      dek: "贴耳佩戴，轮廓干净",
      tags: [
        { en: "金色圈面", cn: "光面反光" },
        { en: "细圈轮廓", cn: "弧线清楚" },
        { en: "轻巧耳饰", cn: "贴耳佩戴" },
      ],
    }, "scene_atmosphere"));
    expect(result?.placement).toBe("inscene");
    expect(result?.bandHeight).toBe(0);
    expect(result?.painted.filter((line) => line.role === "tagEn")).toHaveLength(3);
    const { data, info } = await sharp(result!.buffer).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const inkAt = (x0: number, x1: number) => {
      let lightInk = 0;
      let darkInk = 0;
      for (let y = 560; y < 630; y += 1) {
        for (let x = x0; x < x1; x += 1) {
          const i = (y * info.width + x) * info.channels;
          const luma = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
          if (luma > 200) lightInk += 1;
          if (luma < 50) darkInk += 1;
        }
      }
      return { lightInk, darkInk };
    };
    const left = inkAt(16, 200);
    const right = inkAt(430, 620);
    expect(left.lightInk).toBeGreaterThan(20);
    expect(left.darkInk).toBeLessThan(left.lightInk);
    expect(right.darkInk).toBeGreaterThan(20);
    expect(right.lightInk).toBeLessThan(right.darkInk);
  });

  it("inks each character from the ground under that character", async () => {
    const light = await flat(640, 640, { r: 214, g: 196, b: 168 });
    const stripe = await sharp({
      create: { width: 18, height: 180, channels: 3, background: { r: 92, g: 74, b: 58 } },
    }).png().toBuffer();
    const gold = await sharp({
      create: { width: 160, height: 90, channels: 3, background: { r: 214, g: 168, b: 72 } },
    }).png().toBuffer();
    const cyan = await sharp({
      create: { width: 28, height: 220, channels: 3, background: { r: 72, g: 196, b: 214 } },
    }).png().toBuffer();
    const striped = await sharp(light).composite([
      { input: stripe, left: 168, top: 0 },
      { input: stripe, left: 214, top: 0 },
      { input: gold, left: 250, top: 18 },
    ]).png().toBuffer();
    const title = await composePoster(striped, {
      template: "auto",
      market: "en",
      copy: {
        series: "",
        title: "Wide striped upper\nEasy slip-on opening",
        dek: "Fine woven footbed",
        tags: [
          { en: "Wide strap", cn: "Vertical knit" },
          { en: "Woven bed", cn: "Fine texture" },
          { en: "Cord edge", cn: "Around the sole" },
        ],
      },
      shotKey: "detail",
    });
    expect(title?.placement).toBe("inscene");
    const titleRaw = await sharp(title!.buffer).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const titleTop = Math.floor(title?.stack.titleTop ?? 20);
    let darkOnLight = 0;
    let lightOnLight = 0;
    for (let y = titleTop; y < titleTop + 40; y += 1) {
      for (let x = 20; x < 160; x += 1) {
        const i = (y * titleRaw.info.width + x) * titleRaw.info.channels;
        const luma = 0.2126 * titleRaw.data[i] + 0.7152 * titleRaw.data[i + 1] + 0.0722 * titleRaw.data[i + 2];
        if (luma < 50) darkOnLight += 1;
        if (luma > 200) lightOnLight += 1;
      }
    }
    expect(darkOnLight).toBeGreaterThan(40);
    expect(lightOnLight).toBeLessThan(darkOnLight);

    const framed = await sharp({
      create: { width: 640, height: 640, channels: 3, background: { r: 28, g: 26, b: 24 } },
    }).composite([
      { input: cyan, left: 16, top: 0 },
    ]).png().toBuffer();
    const dek = await composePoster(framed, {
      template: "auto",
      market: "en",
      copy: {
        series: "",
        title: "Matte charging case\nEarbuds sit secure",
        dek: "Open the lid to use",
        tags: [
          { en: "Matte shell", cn: "Fine surface" },
          { en: "Secure seat", cn: "Lid stays shut" },
          { en: "Light body", cn: "Easy to carry" },
        ],
      },
      shotKey: "lifestyle",
    });
    expect(dek?.placement).toBe("inscene");
    const dekRaw = await sharp(dek!.buffer).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const dekTop = Math.floor(dek?.stack.dekTop ?? 80);
    let lightOnDark = 0;
    for (let y = dekTop; y < dekTop + 24; y += 1) {
      for (let x = 56; x < 220; x += 1) {
        const i = (y * dekRaw.info.width + x) * dekRaw.info.channels;
        const luma = 0.2126 * dekRaw.data[i] + 0.7152 * dekRaw.data[i + 1] + 0.0722 * dekRaw.data[i + 2];
        if (luma > 180) lightOnDark += 1;
      }
    }
    expect(lightOnDark).toBeGreaterThan(20);

    const midGold = await flat(640, 640, { r: 168, g: 118, b: 52 });
    const goldLabel = await composePoster(midGold, {
      template: "auto",
      market: "en",
      copy: {
        series: "",
        title: "Gold thin hoop\nClear polished curve",
        dek: "Sits close, clean outline",
        tags: [
          { en: "Light jewel", cn: "Close fit" },
          { en: "Thin hoop", cn: "Clear curve" },
          { en: "Gold face", cn: "Polished shine" },
        ],
      },
      shotKey: "detail",
    });
    expect(goldLabel?.placement).toBe("inscene");
    const goldRaw = await sharp(goldLabel!.buffer).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const tagTop = Math.floor(goldLabel?.stack.tagTop ?? 560);
    let lightOnGold = 0;
    let darkOnGold = 0;
    for (let y = tagTop; y < tagTop + 28; y += 1) {
      for (let x = 24; x < 220; x += 1) {
        const i = (y * goldRaw.info.width + x) * goldRaw.info.channels;
        const luma = 0.2126 * goldRaw.data[i] + 0.7152 * goldRaw.data[i + 1] + 0.0722 * goldRaw.data[i + 2];
        if (luma > 190) lightOnGold += 1;
        if (luma < 55) darkOnGold += 1;
      }
    }
    expect(lightOnGold).toBeGreaterThan(12);
    expect(darkOnGold).toBeLessThan(lightOnGold);

    const warmCloth = await flat(640, 640, { r: 138, g: 97, b: 66 });
    const clothLabel = await composePoster(warmCloth, {
      template: "auto",
      market: "en",
      copy: {
        series: "",
        title: "Gold thin hoop\nClear polished curve",
        dek: "Sits close, clean outline",
        tags: [
          { en: "Gold face", cn: "Polished shine" },
          { en: "Thin hoop", cn: "Clear curve" },
          { en: "Light jewel", cn: "Close fit" },
        ],
      },
      shotKey: "detail",
    });
    expect(clothLabel?.placement).toBe("inscene");
    const clothRaw = await sharp(clothLabel!.buffer).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const clothTagTop = Math.floor(clothLabel?.stack.tagTop ?? 560);
    let lightOnCloth = 0;
    let darkOnCloth = 0;
    for (let y = clothTagTop; y < clothTagTop + 36; y += 1) {
      for (let x = 16; x < 200; x += 1) {
        const i = (y * clothRaw.info.width + x) * clothRaw.info.channels;
        const luma = 0.2126 * clothRaw.data[i] + 0.7152 * clothRaw.data[i + 1] + 0.0722 * clothRaw.data[i + 2];
        if (luma > 190) lightOnCloth += 1;
        if (luma < 55) darkOnCloth += 1;
      }
    }
    expect(darkOnCloth).toBeGreaterThan(12);
    expect(lightOnCloth).toBeLessThan(darkOnCloth);

    const darkField = await flat(640, 640, { r: 16, g: 20, b: 28 });
    const glow = await sharp({
      create: { width: 90, height: 36, channels: 3, background: { r: 40, g: 190, b: 220 } },
    }).png().toBuffer();
    const darkBesideGlow = await sharp(darkField).composite([
      { input: glow, left: 210, top: 560 },
    ]).png().toBuffer();
    const beside = await composePoster(darkBesideGlow, {
      template: "auto",
      market: "en",
      copy: {
        series: "",
        title: "Matte charging case\nEarbuds sit secure",
        dek: "Open the lid to use",
        tags: [
          { en: "Matte shell", cn: "Fine surface" },
          { en: "Secure seat", cn: "Lid stays shut" },
          { en: "Light body", cn: "Easy to carry" },
        ],
      },
      shotKey: "detail",
    });
    expect(beside?.placement).toBe("inscene");
    const besideRaw = await sharp(beside!.buffer).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const besideTagTop = Math.floor(beside?.stack.tagTop ?? 560);
    let lightOnDarkBeside = 0;
    for (let y = besideTagTop; y < besideTagTop + 28; y += 1) {
      for (let x = 16; x < 180; x += 1) {
        const i = (y * besideRaw.info.width + x) * besideRaw.info.channels;
        const luma = 0.2126 * besideRaw.data[i] + 0.7152 * besideRaw.data[i + 1] + 0.0722 * besideRaw.data[i + 2];
        if (luma > 190) lightOnDarkBeside += 1;
      }
    }
    expect(lightOnDarkBeside).toBeGreaterThan(20);

    const midCyan = await sharp({
      create: { width: 36, height: 220, channels: 3, background: { r: 15, g: 148, b: 205 } },
    }).png().toBuffer();
    const cyanEdge = await sharp(darkField).composite([
      { input: midCyan, left: 48, top: 0 },
    ]).png().toBuffer();
    const crossed = await composePoster(cyanEdge, {
      template: "auto",
      market: "zh",
      copy: {
        series: "",
        title: "哑光充电盒\n耳机稳妥收纳",
        dek: "开盖即可取出使用",
        tags: [
          { en: "Matte shell", cn: "哑光盒身" },
          { en: "Secure seat", cn: "稳妥卡位" },
          { en: "Light body", cn: "轻巧机身" },
        ],
      },
      shotKey: "detail",
    });
    expect(crossed?.placement).toBe("inscene");
    const crossedRaw = await sharp(crossed!.buffer).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const crossedTop = Math.floor(crossed?.stack.titleTop ?? 28);
    let darkOnCyan = 0;
    let lightOnCyan = 0;
    let lightOnDarkEdge = 0;
    for (let y = crossedTop; y < crossedTop + 36; y += 1) {
      for (let x = 48; x < 84; x += 1) {
        const i = (y * crossedRaw.info.width + x) * crossedRaw.info.channels;
        const luma = 0.2126 * crossedRaw.data[i] + 0.7152 * crossedRaw.data[i + 1] + 0.0722 * crossedRaw.data[i + 2];
        if (luma < 55) darkOnCyan += 1;
        if (luma > 190) lightOnCyan += 1;
      }
      for (let x = 96; x < 180; x += 1) {
        const i = (y * crossedRaw.info.width + x) * crossedRaw.info.channels;
        const luma = 0.2126 * crossedRaw.data[i] + 0.7152 * crossedRaw.data[i + 1] + 0.0722 * crossedRaw.data[i + 2];
        if (luma > 190) lightOnDarkEdge += 1;
      }
    }
    expect(darkOnCyan).toBeGreaterThan(12);
    expect(lightOnCyan).toBeLessThan(darkOnCyan);
    expect(lightOnDarkEdge).toBeGreaterThan(12);
  });

  it("keeps one ink on a whole character sitting on dark hair or a light case", async () => {
    const hair = await flat(640, 640, { r: 28, g: 22, b: 18 });
    const highlight = await sharp({
      create: { width: 8, height: 80, channels: 3, background: { r: 168, g: 132, b: 104 } },
    }).png().toBuffer();
    const hairWithHighlight = await sharp(hair).composite([
      { input: highlight, left: 46, top: 16 },
    ]).png().toBuffer();
    const onHair = await composePoster(hairWithHighlight, {
      template: "auto",
      market: "en",
      copy: {
        series: "",
        title: "Gold thin hoop\nClear polished curve",
        dek: "Sits close, clean outline",
        tags: [
          { en: "Gold face", cn: "Polished shine" },
          { en: "Thin hoop", cn: "Clear curve" },
          { en: "Light jewel", cn: "Close fit" },
        ],
      },
      shotKey: "in_use",
    }, { detectPeople: nobody });
    expect(onHair?.placement).toBe("inscene");
    const hairRaw = await sharp(onHair!.buffer).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const hairSource = await sharp(hairWithHighlight).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const hairTop = Math.floor(onHair?.stack.titleTop ?? 20);
    let lightOnHair = 0;
    let darkOnHair = 0;
    for (let y = hairTop; y < hairTop + 36; y += 1) {
      for (let x = 16; x < 220; x += 1) {
        const i = (y * hairRaw.info.width + x) * hairRaw.info.channels;
        const changed = Math.abs(hairRaw.data[i] - hairSource.data[i])
          + Math.abs(hairRaw.data[i + 1] - hairSource.data[i + 1])
          + Math.abs(hairRaw.data[i + 2] - hairSource.data[i + 2]);
        if (changed < 40) continue;
        const luma = 0.2126 * hairRaw.data[i] + 0.7152 * hairRaw.data[i + 1] + 0.0722 * hairRaw.data[i + 2];
        if (luma > 180) lightOnHair += 1;
        if (luma < 50) darkOnHair += 1;
      }
    }
    expect(lightOnHair).toBeGreaterThan(20);
    expect(darkOnHair).toBeLessThan(lightOnHair);

    const lightCase = await flat(640, 640, { r: 214, g: 220, b: 226 });
    const onCase = await composePoster(lightCase, {
      template: "auto",
      market: "zh",
      copy: {
        series: "",
        title: "哑光充电盒\n耳机稳妥收纳",
        dek: "开盖即可取出使用",
        tags: [
          { en: "哑光盒身", cn: "细腻表面" },
          { en: "稳妥卡位", cn: "合盖收纳" },
          { en: "轻巧机身", cn: "便于携带" },
        ],
      },
      shotKey: "detail",
    });
    expect(onCase?.placement).toBe("inscene");
    const caseRaw = await sharp(onCase!.buffer).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const caseSource = await sharp(lightCase).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const caseTop = Math.floor(onCase?.stack.titleTop ?? 20);
    let darkOnCase = 0;
    let lightOnCase = 0;
    for (let y = caseTop; y < caseTop + 40; y += 1) {
      for (let x = 16; x < 240; x += 1) {
        const i = (y * caseRaw.info.width + x) * caseRaw.info.channels;
        const changed = Math.abs(caseRaw.data[i] - caseSource.data[i])
          + Math.abs(caseRaw.data[i + 1] - caseSource.data[i + 1])
          + Math.abs(caseRaw.data[i + 2] - caseSource.data[i + 2]);
        if (changed < 40) continue;
        const luma = 0.2126 * caseRaw.data[i] + 0.7152 * caseRaw.data[i + 1] + 0.0722 * caseRaw.data[i + 2];
        if (luma < 50) darkOnCase += 1;
        if (luma > 200) lightOnCase += 1;
      }
    }
    expect(darkOnCase).toBeGreaterThan(20);
    expect(lightOnCase).toBeLessThan(darkOnCase);
  });

  it("keeps a long English title off the face on an in-use frame", async () => {
    const busy = await checker(1024, 1024);
    const strip = await flat(280, 420, { r: 214, g: 176, b: 148 });
    const foot = await flat(1024, 180, { r: 236, g: 226, b: 210 });
    const image = await sharp(busy).composite([
      { input: strip, left: 744, top: 520 },
      { input: foot, left: 0, top: 844 },
    ]).png().toBuffer();
    const result = await composePoster(image, {
      template: "auto",
      market: "en",
      copy: {
        series: "",
        title: "Gold thin hoop\nClear polished curve",
        dek: "Sits close, clean outline",
        tags: [
          { en: "Gold face", cn: "Polished shine" },
          { en: "Thin hoop", cn: "Clear curve" },
          { en: "Light jewel", cn: "Close fit" },
        ],
      },
      shotKey: "in_use",
    }, { detectPeople: () => someone(1024, 1024) });
    expect(result?.placement).toBe("inscene");
    expect(result?.bandHeight).toBe(0);
    expect(result?.painted.filter((line) => line.role === "title").map((line) => line.text)).toEqual([
      "Gold thin hoop",
      "Clear polished curve",
    ]);
    expect(result?.stack.titleTop ?? 0).toBeLessThan(result?.stack.tagTop ?? 0);
    expect(result?.painted.filter((line) => line.role === "tagEn")).toHaveLength(3);
  });

  it("keeps the title stack above the bottom points when a face pushes type down", async () => {
    const image = await checker(640, 640);
    const open = await flat(640, 220, { r: 236, g: 226, b: 210 });
    const framed = await sharp(image).composite([{ input: open, left: 0, top: 420 }]).png().toBuffer();
    const result = await composePoster(framed, job({
      series: "",
      title: "金色细圈耳饰\n光面弧线清楚",
      dek: "贴耳佩戴，轮廓干净",
      tags: [
        { en: "金色圈面", cn: "光面反光" },
        { en: "细圈轮廓", cn: "弧线清楚" },
        { en: "轻巧耳饰", cn: "贴耳佩戴" },
      ],
    }, "in_use"), {
      detectPeople: () => Promise.resolve({
        present: true,
        boxes: [{ left: 20, top: 16, right: 580, bottom: 546, part: "body" }],
        detector: "ssdlite",
      }),
    });
    expect(result?.placement).toBe("inscene");
    expect(result?.bandHeight).toBe(0);
    expect(result?.stack.titleTop ?? 0).toBeGreaterThan(400);
    expect(result?.stack.titleTop ?? 0).toBeLessThan(result?.stack.dekTop ?? 0);
    expect(result?.stack.dekTop ?? 0).toBeLessThan(result?.stack.tagTop ?? 0);
    expect(result?.painted.filter((line) => line.role === "title")).toHaveLength(2);
    expect(result?.painted.filter((line) => line.role === "tagEn")).toHaveLength(3);
  });

  it("letters above a person when the quiet zone does not meet them", async () => {
    const image = await flat(320, 480, { r: 246, g: 244, b: 240 });
    const result = await composePoster(image, job(SHORT, "in_use"), {
      detectPeople: () => Promise.resolve({
        present: true,
        boxes: [{ left: 40, top: 340, right: 280, bottom: 470, part: "body" }],
        detector: "ssdlite",
      }),
    });
    expect(result?.placement).toBe("inscene");
    expect(result?.bandHeight).toBe(0);
  });

  it("skips in_use when a person fills the frame and letters a still life", async () => {
    const image = await flat(320, 320, { r: 246, g: 244, b: 240 });
    const still = await composePoster(image, job(SHORT, "in_use"), { detectPeople: nobody });
    expect(still?.placement).toBe("inscene");
    expect(still?.bandHeight).toBe(0);

    const blocked = await composePoster(image, job(SHORT, "in_use"), {
      detectPeople: () => someone(320, 320),
    });
    expect(blocked).toBeNull();
  });

  it("does not fall back to a band when a detected person leaves no quiet zone", async () => {
    const image = await checker(240, 320);
    const skipped = await composePoster(image, job(SHORT, "in_use"), {
      detectPeople: () => someone(240, 320),
    });
    expect(skipped == null || skipped.bandHeight === 0).toBe(true);
    expect(skipped?.placement).not.toBe("compact");
    try {
      const open = await composePoster(image, job(SHORT, "in_use"), { detectPeople: nobody });
      expect(open?.placement).not.toBe("compact");
      expect(open?.bandHeight ?? 0).toBe(0);
    } catch (error) {
      expect(error).toMatchObject({ message: "poster_overlay_failed" });
    }
  });

  it("does not band an in_use frame when there is no quiet zone, fill is low, and a person is present", async () => {
    const image = await flat(512, 512, { r: 246, g: 244, b: 240 });
    const lowerPerson = () => Promise.resolve({
      present: true,
      boxes: [{ left: 80, top: 360, right: 430, bottom: 500, part: "body" as const }],
      detector: "ssdlite" as const,
    });
    const above = await composePoster(image, job(SHORT, "in_use"), {
      detectPeople: lowerPerson,
      quietZone: { edgeMeanMax: -1 },
    });
    expect(above?.placement).toBe("inscene");
    expect(above?.bandHeight).toBe(0);
    const still = await composePoster(image, job(SHORT, "in_use"), {
      detectPeople: nobody,
      quietZone: { edgeMeanMax: -1 },
    });
    expect(still?.placement).toBe("inscene");
    expect(still?.bandHeight).toBe(0);
  });

  it("does not band an in_use frame when contrast or product collision fails and a person is only in the lower frame", async () => {
    const gray = await flat(360, 480, { r: 125, g: 125, b: 125 });
    const lowerPerson = () => Promise.resolve({
      present: true,
      boxes: [{ left: 40, top: 400, right: 320, bottom: 470, part: "body" as const }],
      detector: "ssdlite" as const,
    });
    const contrastOpen = await composePoster(gray, job(SHORT, "in_use"), { detectPeople: nobody });
    expect(contrastOpen?.placement).toBe("inscene");
    expect(contrastOpen?.bandHeight).toBe(0);
    const contrastBlocked = await composePoster(gray, job(SHORT, "in_use"), { detectPeople: lowerPerson });
    expect(contrastBlocked?.placement).toBe("inscene");
    expect(contrastBlocked?.bandHeight).toBe(0);

    const paper = await flat(360, 480, { r: 246, g: 244, b: 240 });
    const collisionOpen = await composePoster(paper, job(SHORT, "in_use"), {
      detectPeople: nobody,
      quietZone: { collisionFracMax: -1 },
    });
    expect(collisionOpen?.placement).toBe("inscene");
    expect(collisionOpen?.bandHeight).toBe(0);
    const collisionBlocked = await composePoster(paper, job(SHORT, "in_use"), {
      detectPeople: lowerPerson,
      quietZone: { collisionFracMax: -1 },
    });
    expect(collisionBlocked?.placement).toBe("inscene");
    expect(collisionBlocked?.bandHeight).toBe(0);
  });

  it("letters a beige still life mislabeled in_use when the detector finds nobody", async () => {
    const image = await flat(280, 360, { r: 214, g: 186, b: 156 });
    const result = await composePoster(image, job(SHORT, "in_use"), { detectPeople: nobody });
    expect(result).not.toBeNull();
    expect(result?.placement === "inscene" || result?.placement === "compact").toBe(true);
    expect(result?.painted.filter((line) => line.role === "title").map((line) => line.text).join("")).toContain("顶级音质");
  });

  it("reads edge density from configuration", async () => {
    const image = await checker(240, 240);
    const { data, info } = await sharp(image).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const source = { data, width: info.width, height: info.height, channels: info.channels };
    const strict = findQuietRects(source, resolveQuietZoneConfig({ edgeMeanMax: 1 }));
    const open = findQuietRects(source, resolveQuietZoneConfig({
      edgeMeanMax: 10_000,
      lumStdMax: 10_000,
      productFracMax: 1,
    }));
    expect(strict.rects).toHaveLength(0);
    expect(open.rects.length).toBeGreaterThan(0);
  });

  it("searches quiet zones on a downsampled field", async () => {
    const image = await flat(900, 900, { r: 250, g: 250, b: 250 });
    const { data, info } = await sharp(image).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const search = findQuietRects({ data, width: info.width, height: info.height, channels: info.channels });
    expect(search.analysis.width).toBeLessThanOrEqual(256);
    expect(search.analysis.height).toBeLessThanOrEqual(256);
    expect(search.rects.length).toBeGreaterThan(0);
    expect(search.rects[0].y + search.rects[0].h / 2).toBeLessThan(900 * 0.5);
  });
});

describe("poster wording", () => {
  it("drops a whole clause instead of cutting a word", () => {
    const title = "半开充盒，珠光白壳可见";
    const size = 48;
    const first = measurePosterText("半开充盒", size, "bold", 0, "zh");
    const fitted = shortenToComplete(title, first + 1, size, "bold", 0, 2, "zh");
    expect(fitted).toBe("半开充盒");
    expect(fitted).not.toContain("珠光白壳可");
    expect(shortenToComplete("Pearl white", 8, 48, "bold", 0, 1, "en")).toBeNull();
  });

  it("does not paint the truncated counterexample", async () => {
    const image = await flat(360, 360, { r: 248, g: 246, b: 242 });
    const result = await composePoster(image, job({
      series: "AURA POD 无线充盒",
      title: "半开充盒，珠光白壳可见",
      dek: "顶盖折线清晰可辨。",
      tags: [{ en: "CASE", cn: "白壳" }],
    }));
    const title = result?.painted.filter((line) => line.role === "title").map((line) => line.text).join("") ?? "";
    expect(title.endsWith("壳可")).toBe(false);
    expect(title === "半开充盒" || title.includes("可见")).toBe(true);
  });
});

describe("shot eligibility", () => {
  it("accepts lifestyle and scene_atmosphere and refuses brand shots", () => {
    const copy = { title: "Hello" };
    expect(parsePosterJob({ enabled: true, copy }, "lifestyle")?.shotKey).toBe("lifestyle");
    expect(parsePosterJob({ enabled: true, copy }, "scene_atmosphere")?.shotKey).toBe("scene_atmosphere");
    expect(parsePosterJob({ enabled: true, copy }, "brand_story")).toBeNull();
    expect(parsePosterJob({ enabled: true, copy }, "gift_accessory")).toBeNull();
  });
});
