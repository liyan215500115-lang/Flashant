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
/** Empty space between the three bottom columns, at the 1024 reference. */
const COLUMN_GAP = 32;
/** Top lines stay in the left (or right, for Arabic) empty band so they do not cross the product. */
const TITLE_BAND = 0.56;
const MIN_TITLE = 15;
const MIN_POINT = 16;
const MIN_SUB = 13;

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

function lineWidth(
  text: string,
  size: number,
  weight: "regular" | "bold",
  language: SellingPointLanguage,
  trackingEm: number,
): number {
  const drawn = drawSellingPointLine(text, size, weight, language, 0, size, trackingEm);
  return Math.max(0, drawn.box.x2 - drawn.box.x1);
}

/** Largest size at or below maxSize whose ink is no wider than maxWidth. */
function sizeThatFits(
  text: string,
  maxSize: number,
  maxWidth: number,
  weight: "regular" | "bold",
  language: SellingPointLanguage,
  trackingEm: number,
): number {
  if (lineWidth(text, maxSize, weight, language, trackingEm) <= maxWidth) return maxSize;
  let low = 8;
  let high = maxSize;
  let best = 8;
  for (let step = 0; step < 10; step += 1) {
    const mid = (low + high) / 2;
    if (lineWidth(text, mid, weight, language, trackingEm) <= maxWidth) {
      best = mid;
      low = mid;
    } else {
      high = mid;
    }
  }
  return best;
}

function wrapLines(
  text: string,
  size: number,
  maxWidth: number,
  weight: "regular" | "bold",
  language: SellingPointLanguage,
  trackingEm: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length < 2) return [text];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (!current || lineWidth(next, size, weight, language, trackingEm) <= maxWidth) current = next;
    else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [text];
}

/**
 * Shrink a line until it fits. If it is still wider at the readable floor and has
 * spaces, wrap it and keep each piece inside the column.
 */
function placeFitted(
  text: string,
  maxSize: number,
  minSize: number,
  maxWidth: number,
  weight: "regular" | "bold",
  language: SellingPointLanguage,
  trackingEm: number,
  inkTop: number,
  align: { edge: "left" | "right"; at: number } | { edge: "center"; at: number },
  lineGap: number,
): Placed {
  const single = sizeThatFits(text, maxSize, maxWidth, weight, language, trackingEm);
  const lines = single + 0.4 >= minSize
    ? [text]
    : wrapLines(text, minSize, maxWidth, weight, language, trackingEm);
  const size = lines.length === 1
    ? single
    : Math.min(
      minSize,
      ...lines.map((line) => sizeThatFits(line, minSize, maxWidth, weight, language, trackingEm)),
    );
  const paths: string[] = [];
  let top = inkTop;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const line of lines) {
    const placed = placeLine(line, size, weight, language, trackingEm, top, align);
    paths.push(...placed.paths);
    x0 = Math.min(x0, placed.box.x0);
    y0 = Math.min(y0, placed.box.y0);
    x1 = Math.max(x1, placed.box.x1);
    y1 = Math.max(y1, placed.box.y1);
    top = placed.box.y1 + lineGap;
  }
  return { paths, text, role: "", box: { x0, y0, x1, y1 } };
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
  const titleMax = Math.min(width - 2 * left, width * TITLE_BAND);
  const series = placeFitted(
    layers.series,
    SERIES_SIZE * s,
    MIN_SUB * s,
    titleMax,
    "regular",
    language,
    0.06,
    SERIES_TOP * s,
    edge,
    4 * s,
  );
  series.role = "series";
  const title1 = placeFitted(
    layers.title1,
    TITLE_SIZE * s,
    MIN_TITLE * s,
    titleMax,
    "bold",
    language,
    0.02,
    series.box.y1 + 1 + GAP_S_T1 * s,
    edge,
    4 * s,
  );
  title1.role = "title1";
  const title2 = placeFitted(
    layers.title2,
    TITLE_SIZE * s,
    MIN_TITLE * s,
    titleMax,
    "bold",
    language,
    0.02,
    title1.box.y1 + 1 + GAP_T1_T2 * s,
    edge,
    4 * s,
  );
  title2.role = "title2";
  const dek = placeFitted(
    layers.dek,
    DEK_SIZE * s,
    MIN_SUB * s,
    titleMax,
    "regular",
    language,
    0.04,
    title2.box.y1 + 1 + GAP_T2_D * s,
    edge,
    4 * s,
  );
  dek.role = "dek";
  const gutter = COLUMN_GAP * s;
  const colW = (width - 2 * left - 2 * gutter) / 3;
  const points = layers.points.map((point, index) => {
    const cx = left + colW / 2 + index * (colW + gutter);
    const main = placeFitted(
      point.main,
      BOT_SIZE * s,
      MIN_POINT * s,
      colW,
      "bold",
      language,
      0.04,
      height - (REF - BOT_MAIN_TOP) * s,
      { edge: "center", at: cx },
      4 * s,
    );
    main.role = `point${index}`;
    const sub = placeFitted(
      point.sub,
      BOT_SUB_SIZE * s,
      MIN_SUB * s,
      colW,
      "regular",
      language,
      0.06,
      main.box.y1 + 1 + BOT_SUB_GAP * s,
      { edge: "center", at: cx },
      4 * s,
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
