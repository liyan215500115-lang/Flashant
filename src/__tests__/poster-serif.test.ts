import { describe, expect, it } from "vitest";
import { statSync } from "fs";
import sharp from "sharp";
import { composePoster } from "@/lib/poster/compose";
import { layStack } from "@/lib/poster/typography";

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function contrast(a: number[], b: number[]): number {
  const lum = (rgb: number[]) => 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
  const light = Math.max(lum(a), lum(b));
  const dark = Math.min(lum(a), lum(b));
  return (light + 0.05) / (dark + 0.05);
}

function darkest(
  data: Buffer,
  width: number,
  channels: number,
  top: number,
  bottom: number,
): number[] {
  let best = Number.POSITIVE_INFINITY;
  let rgb = [255, 255, 255];
  const y0 = Math.max(0, Math.floor(top));
  const y1 = Math.min(Math.ceil(bottom), Math.floor(data.length / (width * channels)));
  for (let y = y0; y < y1; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const i = (y * width + x) * channels;
      const sum = data[i] + data[i + 1] + data[i + 2];
      if (sum < best) {
        best = sum;
        rgb = [data[i], data[i + 1], data[i + 2]];
      }
    }
  }
  return rgb;
}

describe("source han serif packaging", () => {
  it("vendors the CN subset at the accepted byte sizes", () => {
    const bold = statSync("assets/fonts/source-han-serif/SourceHanSerifCN-Bold.otf").size;
    const regular = statSync("assets/fonts/source-han-serif/SourceHanSerifCN-Regular.otf").size;
    expect(bold).toBe(12094680);
    expect(regular).toBe(11626108);
    expect(statSync("assets/fonts/source-han-serif/LICENSE.txt").size).toBeGreaterThan(1000);
  });

  it("keeps title bold and the other roles regular, without shouting the English tag", () => {
    const laid = layStack({
      series: "Aura",
      title: "标题",
      dek: "辅线",
      tags: [{ en: "glass", cn: "玻璃" }],
    }, 40, 1024, 800, "zh");
    expect(laid.runs.find((run) => run.role === "title")).toMatchObject({ weight: "bold", trackingEm: 0 });
    expect(laid.runs.find((run) => run.role === "series")).toMatchObject({ weight: "regular", trackingEm: 0.04 });
    expect(laid.runs.find((run) => run.role === "dek")).toMatchObject({ weight: "regular", trackingEm: 0 });
    expect(laid.runs.find((run) => run.role === "tagEn")?.text).toBe("glass");
    expect(laid.runs.find((run) => run.role === "tagEn")).toMatchObject({ weight: "regular", trackingEm: 0.04 });
    expect(laid.runs.find((run) => run.role === "tagCn")).toMatchObject({ weight: "regular", trackingEm: 0 });
  });
});

describe("composed serif contrast", () => {
  it("measures title and dek on the rendered light frames", async () => {
    const cases = [
      { width: 1024, height: 1024, label: "1:1" },
      { width: 768, height: 1024, label: "3:4" },
    ] as const;
    for (const frame of cases) {
      const image = await sharp({
        create: { width: frame.width, height: frame.height, channels: 3, background: { r: 246, g: 244, b: 240 } },
      }).png().toBuffer();
      const result = await composePoster(image, {
        template: "auto",
        market: "zh",
        copy: { series: "", title: "顶级音质", dek: "超绝享受", tags: [{ en: "case", cn: "白壳" }] },
        shotKey: "multi_angle",
      });
      expect(result?.placement).toBe("inscene");
      const { data, info } = await sharp(result!.buffer).raw().toBuffer({ resolveWithObject: true });
      const bg = darkest(data, info.width, info.channels, info.height - 24, info.height - 4);
      const titleInk = darkest(
        data,
        info.width,
        info.channels,
        result!.stack.titleTop ?? 0,
        (result!.stack.titleTop ?? 0) + (frame.width === 1024 ? 58 : 49),
      );
      const dekTop = result!.stack.dekTop ?? 0;
      const dekInk = darkest(data, info.width, info.channels, dekTop, dekTop + (frame.width === 1024 ? 22 : 16));
      const tagTop = result!.stack.tagTop ?? 0;
      const tagInk = darkest(data, info.width, info.channels, tagTop, tagTop + 20);
      const titleContrast = contrast(titleInk, bg);
      const dekContrast = contrast(dekInk, bg);
      const tagContrast = contrast(tagInk, bg);
      console.info(`${frame.label} title ${titleContrast.toFixed(2)} ink ${titleInk.join(",")} dek ${dekContrast.toFixed(2)} ink ${dekInk.join(",")} tag ${tagContrast.toFixed(2)} ink ${tagInk.join(",")} bg ${bg.join(",")}`);
      expect(titleContrast).toBeGreaterThanOrEqual(4.5);
      expect(dekContrast).toBeGreaterThanOrEqual(3.5);
      expect(tagContrast).toBeGreaterThanOrEqual(3.5);
    }

    const data = Buffer.alloc(768 * 1024 * 3);
    for (let y = 0; y < 1024; y += 1) {
      for (let x = 0; x < 768; x += 1) {
        const on = ((x >> 3) ^ (y >> 3)) & 1;
        const i = (y * 768 + x) * 3;
        const value = on ? 24 : 230;
        data[i] = value;
        data[i + 1] = value;
        data[i + 2] = value;
      }
    }
    const checker = await sharp(data, { raw: { width: 768, height: 1024, channels: 3 } }).png().toBuffer();
    const compact = await composePoster(checker, {
      template: "auto",
      market: "zh",
      copy: { series: "", title: "居家慢步", dek: "一双就够", tags: [] },
      shotKey: "lifestyle",
    });
    expect(compact?.placement).toBe("compact");
    expect(compact?.bandHeight).toBe(121);
    const rendered = await sharp(compact!.buffer).raw().toBuffer({ resolveWithObject: true });
    const bandTop = rendered.info.height - (compact?.bandHeight ?? 0);
    const plate = darkest(rendered.data, rendered.info.width, rendered.info.channels, bandTop + 2, bandTop + 6);
    const titleInk = darkest(
      rendered.data,
      rendered.info.width,
      rendered.info.channels,
      compact!.stack.titleTop ?? bandTop,
      (compact!.stack.titleTop ?? bandTop) + 49,
    );
    const dekTop = compact!.stack.dekTop ?? bandTop;
    const dekInk = darkest(rendered.data, rendered.info.width, rendered.info.channels, dekTop, dekTop + 16);
    const titleContrast = contrast(titleInk, plate);
    const dekContrast = contrast(dekInk, plate);
    console.info(`compact 3:4 band ${compact?.bandHeight} title ${titleContrast.toFixed(2)} dek ${dekContrast.toFixed(2)} plate ${plate.join(",")}`);
    expect(titleContrast).toBeGreaterThanOrEqual(4.5);
    expect(dekContrast).toBeGreaterThanOrEqual(3.5);
  }, 60_000);
});
