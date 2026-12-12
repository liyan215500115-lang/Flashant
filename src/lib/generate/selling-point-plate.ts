import sharp from "sharp";
import type { SellingPointLanguage, SellingPointLayers } from "@/lib/generate/selling-point-copy";
import { drawSellingPointLine } from "@/lib/generate/selling-point-font";

/**
 * Fixed 核心卖点 plate from the v3 comp.
 * Top-left four lines share one ink left edge. The title stays two lines.
 * Three bottom columns each have a bold main word and one smaller line.
 * Positions scale with the frame. Nothing is dropped to fit a quiet zone.
 */

const INK_DARK = "#24201C";
const INK_LIGHT = "#F3EEE6";

const REF = 1024;
const LEFT = 56;
const SERIES_TOP = 24;
const SERIES_SIZE = 18;
const TITLE_SIZE = 36;
const DEK_SIZE = 18;
const BOT_SIZE = 40;
const BOT_SUB_SIZE = 26;
const GAP_S_T1 = 20;
const GAP_T1_T2 = 14;
const GAP_T2_D = 22;
const BOT_MAIN_TOP = 838;
const BOT_SUB_GAP = 16;

interface Placed {
  paths: string[];
  box: { x0: number; y0: number; x1: number; y1: number };
  text: string;
  role: string;
}

function placeLine(
  text: string,
  size: number,
  weight: "regular" | "bold",
  language: SellingPointLanguage,
  trackingEm: number,
  inkTop: number,
  align: { edge: "left" | "right"; at: number } | { edge: "center"; at: number },
): Placed {
  const probe = drawSellingPointLine(text, size, weight, language, 0, size, trackingEm);
  const dx = align.edge === "center"
    ? align.at - (probe.box.x1 + probe.box.x2) / 2
    : align.edge === "right"
      ? align.at - probe.box.x2
      : align.at - probe.box.x1;
  const dy = inkTop - probe.box.y1;
  const drawn = drawSellingPointLine(text, size, weight, language, dx, size + dy, trackingEm);
  return {
    paths: drawn.paths,
    text,
    role: "",
    box: {
      x0: Math.round(drawn.box.x1),
      y0: Math.round(drawn.box.y1),
      x1: Math.round(drawn.box.x2),
      y1: Math.round(drawn.box.y2),
    },
  };
}

function scaleOf(width: number, height: number): number {
  return Math.min(width, height) / REF;
}

export interface SellingPointPlate {
  buffer: Buffer;
  ink: "dark" | "light";
  lines: Array<{ role: string; text: string; box: Placed["box"] }>;
}

async function regionLuma(
  data: Buffer,
  width: number,
  channels: number,
  box: Placed["box"],
): Promise<number> {
  const samples: number[] = [];
  const x0 = Math.max(0, box.x0);
  const x1 = Math.min(width - 1, box.x1);
  const y0 = Math.max(0, box.y0);
  const y1 = Math.min(Math.floor(data.length / (width * channels)) - 1, box.y1);
  for (let y = y0; y <= y1; y += 3) {
    for (let x = x0; x <= x1; x += 3) {
      const i = (y * width + x) * channels;
      samples.push((data[i] + data[i + 1] + data[i + 2]) / 3);
    }
  }
  if (samples.length === 0) return 255;
  samples.sort((a, b) => a - b);
  return samples[Math.floor(samples.length / 2)];
}

function layout(
  layers: SellingPointLayers,
  width: number,
  height: number,
  language: SellingPointLanguage,
  factor = 1,
): Placed[] {
  const s = scaleOf(width, height) * factor;
  const left = LEFT * s;
  const rtl = language === "ar";
  const edge = rtl
    ? { edge: "right" as const, at: width - left }
    : { edge: "left" as const, at: left };
  const series = placeLine(layers.series, SERIES_SIZE * s, "regular", language, 0.06, SERIES_TOP * s, edge);
  series.role = "series";
  const title1 = placeLine(
    layers.title1,
    TITLE_SIZE * s,
    "bold",
    language,
    0.02,
    series.box.y1 + 1 + GAP_S_T1 * s,
    edge,
  );
  title1.role = "title1";
  const title2 = placeLine(
    layers.title2,
    TITLE_SIZE * s,
    "bold",
    language,
    0.02,
    title1.box.y1 + 1 + GAP_T1_T2 * s,
    edge,
  );
  title2.role = "title2";
  const dek = placeLine(
    layers.dek,
    DEK_SIZE * s,
    "regular",
    language,
    0.04,
    title2.box.y1 + 1 + GAP_T2_D * s,
    edge,
  );
  dek.role = "dek";
  const colW = (width - 2 * left) / 3;
  const points = layers.points.map((point, index) => {
    const cx = left + colW * (index + 0.5);
    const main = placeLine(
      point.main,
      BOT_SIZE * s,
      "bold",
      language,
      0.04,
      height - (REF - BOT_MAIN_TOP) * s,
      { edge: "center", at: cx },
    );
    main.role = `point${index}`;
    const sub = placeLine(
      point.sub,
      BOT_SUB_SIZE * s,
      "regular",
      language,
      0.06,
      main.box.y1 + 1 + BOT_SUB_GAP * s,
      { edge: "center", at: cx },
    );
    sub.role = `point${index}sub`;
    return [main, sub];
  });
  return [series, title1, title2, dek, ...points.flat()];
}

/**
 * Draw the four layers. Both title lines and all three points are always drawn.
 * Ink follows the ground behind the type. The frame size is unchanged.
 */
export async function renderSellingPointPlate(
  image: Buffer,
  layers: SellingPointLayers,
  language: SellingPointLanguage = "zh",
): Promise<SellingPointPlate> {
  const base = await sharp(image).rotate().png().toBuffer();
  const meta = await sharp(base).metadata();
  const width = meta.width ?? REF;
  const height = meta.height ?? REF;
  const placed = layout(layers, width, height, language);
  const raw = await sharp(base).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const lumas = await Promise.all(placed.map((line) => regionLuma(
    raw.data,
    raw.info.width,
    raw.info.channels,
    line.box,
  )));
  const luma = lumas.reduce((sum, value) => sum + value, 0) / Math.max(1, lumas.length);
  const ink = luma < 140 ? "light" : "dark";
  const fill = ink === "light" ? INK_LIGHT : INK_DARK;
  const overlays = await Promise.all(placed.flatMap((line) => line.paths.map(async (d) => {
    const svg = Buffer.from(
      `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><path d="${d}" fill="${fill}" fill-rule="nonzero"/></svg>`,
    );
    const input = await sharp(svg).png().toBuffer();
    return { input, top: 0, left: 0 };
  })));
  const buffer = await sharp(base).composite(overlays).png().toBuffer();
  return {
    buffer,
    ink,
    lines: placed.map((line) => ({ role: line.role, text: line.text, box: line.box })),
  };
}
