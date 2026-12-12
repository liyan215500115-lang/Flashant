import { readFileSync } from "fs";
import path from "path";
import { parse as parseFont } from "opentype.js";
import sharp from "sharp";
import type { SellingPointLayers } from "@/lib/generate/selling-point-copy";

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

interface Face {
  getPath(text: string, x: number, y: number, fontSize: number): {
    toPathData(decimalPlaces?: number): string;
    getBoundingBox(): { x1: number; y1: number; x2: number; y2: number };
  };
  getAdvanceWidth(text: string, fontSize: number): number;
}

let faces: { regular: Face; bold: Face } | null = null;

function fontFaces(): { regular: Face; bold: Face } {
  if (faces) return faces;
  const dir = path.join(process.cwd(), "assets", "fonts", "source-han-serif");
  faces = {
    regular: parseFont(readFileSync(path.join(dir, "SourceHanSerifCN-Regular.otf"))) as unknown as Face,
    bold: parseFont(readFileSync(path.join(dir, "SourceHanSerifCN-Bold.otf"))) as unknown as Face,
  };
  return faces;
}

interface Placed {
  paths: string[];
  box: { x0: number; y0: number; x1: number; y1: number };
  text: string;
  role: string;
}

function trackedPath(
  face: Face,
  text: string,
  size: number,
  trackingEm: number,
  x: number,
  baseline: number,
): { paths: string[]; box: { x1: number; y1: number; x2: number; y2: number } } {
  const paths: string[] = [];
  let cursor = x;
  let x1 = Infinity;
  let y1 = Infinity;
  let x2 = -Infinity;
  let y2 = -Infinity;
  const chars = Array.from(text);
  chars.forEach((ch, index) => {
    // Fractional origins make opentype.js emit NaN in some Source Han contours
    // (盖, 横, 缝), and librsvg then drops those strokes.
    const glyph = face.getPath(ch, Math.round(cursor), Math.round(baseline), size);
    const box = glyph.getBoundingBox();
    if (box.x2 > box.x1 && box.y2 > box.y1) {
      x1 = Math.min(x1, box.x1);
      y1 = Math.min(y1, box.y1);
      x2 = Math.max(x2, box.x2);
      y2 = Math.max(y2, box.y2);
    }
    const data = glyph.toPathData(1);
    if (data.trim() && !data.includes("NaN")) paths.push(data);
    cursor += face.getAdvanceWidth(ch, size);
    if (index < chars.length - 1) cursor += trackingEm * size;
  });
  return { paths, box: { x1, y1, x2, y2 } };
}

function placeLine(
  face: Face,
  text: string,
  size: number,
  trackingEm: number,
  inkLeft: number,
  inkTop: number,
  centerX?: number,
): Placed {
  const probe = trackedPath(face, text, size, trackingEm, 0, size);
  const width = probe.box.x2 - probe.box.x1;
  const targetLeft = centerX === undefined ? inkLeft : centerX - width / 2;
  const dx = targetLeft - probe.box.x1;
  const dy = inkTop - probe.box.y1;
  const drawn = trackedPath(face, text, size, trackingEm, dx, size + dy);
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

function layout(layers: SellingPointLayers, width: number, height: number, factor = 1): Placed[] {
  const s = scaleOf(width, height) * factor;
  const { regular, bold } = fontFaces();
  const left = LEFT * s;
  const series = placeLine(regular, layers.series, SERIES_SIZE * s, 0.06, left, SERIES_TOP * s);
  series.role = "series";
  const title1 = placeLine(
    bold,
    layers.title1,
    TITLE_SIZE * s,
    0.02,
    left,
    series.box.y1 + 1 + GAP_S_T1 * s,
  );
  title1.role = "title1";
  const title2 = placeLine(
    bold,
    layers.title2,
    TITLE_SIZE * s,
    0.02,
    left,
    title1.box.y1 + 1 + GAP_T1_T2 * s,
  );
  title2.role = "title2";
  const dek = placeLine(
    regular,
    layers.dek,
    DEK_SIZE * s,
    0.04,
    left,
    title2.box.y1 + 1 + GAP_T2_D * s,
  );
  dek.role = "dek";
  const colW = (width - 2 * left) / 3;
  const points = layers.points.map((point, index) => {
    const cx = left + colW * (index + 0.5);
    const main = placeLine(bold, point.main, BOT_SIZE * s, 0.04, left, height - (REF - BOT_MAIN_TOP) * s, cx);
    main.role = `point${index}`;
    const sub = placeLine(
      regular,
      point.sub,
      BOT_SUB_SIZE * s,
      0.06,
      left,
      main.box.y1 + 1 + BOT_SUB_GAP * s,
      cx,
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
): Promise<SellingPointPlate> {
  const base = await sharp(image).rotate().png().toBuffer();
  const meta = await sharp(base).metadata();
  const width = meta.width ?? REF;
  const height = meta.height ?? REF;
  const placed = layout(layers, width, height);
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
