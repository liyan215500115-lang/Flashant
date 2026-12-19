import sharp from "sharp";
import { type BandRatio } from "@/lib/poster/compact-band";
import {
  posterHasType,
  type PosterCopy,
  type PosterJob,
  type PosterTemplateChoice,
} from "@/lib/poster/copy";
import { shapePosterText, type PosterWeight, type ShapedGlyph } from "@/lib/poster/fonts";
import { commandsToPath } from "@/lib/generate/selling-point-font";
import type { PosterLanguage } from "@/lib/poster/options";
import {
  detectPeople,
  intersectsPerson,
  type PersonDetector,
  type PersonHit,
} from "@/lib/poster/person-detect";
import {
  prepareQuietField,
  resolveQuietZoneConfig,
  type PixelSource,
  type QuietRect,
  type QuietZoneConfig,
} from "@/lib/poster/quiet-zone";
import { fitStack, layoutCompleteStack, px, SERIF_TITLE_STEPS, type LaidRun, type PosterRole } from "@/lib/poster/typography";

export type PosterTemplate = "A" | "B" | "C";
export type FrameRatio = "portrait" | "square" | "landscape";
export type PosterPlacement = "inscene" | "compact";

const INK = "#2A241C";
const PAPER = "#F3EEE6";
const INK_FIELD = "#201B16";
/** Spec §5: alpha at most 0.28. 71/255 stays under that cap. */
const SCRIM_ALPHA = 71 / 255;

const INSCENE_TITLE_STEPS = SERIF_TITLE_STEPS;

export interface PosterComposeResult {
  buffer: Buffer;
  template: PosterTemplate;
  requested: PosterTemplateChoice;
  fallback: "collision" | "contrast" | "quiet_zone" | "scrim" | "fit" | "white_ground" | "product_fill" | null;
  placement: PosterPlacement;
  market: string;
  copy: PosterCopy;
  canvas: { width: number; height: number };
  photo: { left: number; top: number; width: number; height: number };
  /** Compact band height. Zero when type sits in the photo. */
  bandHeight: number;
  plinthHeight: number;
  masthead: number;
  painted: { role: PosterRole; text: string }[];
  /** Tops of the em boxes, used to prove empty layers leave no gap. */
  stack: { titleTop: number | null; dekTop: number | null; tagTop: number | null };
}

export interface PosterComposeOptions {
  /** Replaces MoveNet. Production callers leave this unset. */
  detectPeople?: PersonDetector;
  quietZone?: Partial<QuietZoneConfig>;
}

interface Rgb {
  r: number;
  g: number;
  b: number;
}

interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface InkChoice {
  color: string;
  softAlpha: number;
}

interface Run {
  role: PosterRole;
  text: string;
  x: number;
  baseline: number;
  fontSize: number;
  weight: PosterWeight;
  trackingEm: number;
  color: string;
  alpha: number;
  align: "left";
  contrastMin: number;
  /** Per-glyph ink when one line crosses light and dark ground. */
  glyphColors?: string[];
}

interface Scrim {
  left: number;
  top: number;
  width: number;
  height: number;
  color: string;
  alpha: number;
}

interface Plan {
  template: PosterTemplate;
  placement: PosterPlacement;
  fallback: PosterComposeResult["fallback"];
  canvas: { width: number; height: number };
  plate: string | null;
  plateBox: { left: number; top: number; width: number; height: number } | null;
  scrim: Scrim | null;
  runs: Run[];
  bandHeight: number;
}

export function frameRatio(width: number, height: number): FrameRatio {
  const ratio = width / height;
  if (Math.abs(ratio - 1) <= 0.08) return "square";
  return ratio < 1 ? "portrait" : "landscape";
}

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function contrastRatio(a: Rgb, b: Rgb): number {
  const l1 = 0.2126 * channel(a.r) + 0.7152 * channel(a.g) + 0.0722 * channel(a.b);
  const l2 = 0.2126 * channel(b.r) + 0.7152 * channel(b.g) + 0.0722 * channel(b.b);
  const light = Math.max(l1, l2);
  const dark = Math.min(l1, l2);
  return (light + 0.05) / (dark + 0.05);
}

function hexToRgb(hex: string): Rgb {
  return {
    r: Number.parseInt(hex.slice(1, 3), 16),
    g: Number.parseInt(hex.slice(3, 5), 16),
    b: Number.parseInt(hex.slice(5, 7), 16),
  };
}

function blend(fg: Rgb, bg: Rgb, alpha: number): Rgb {
  return {
    r: Math.round(fg.r * alpha + bg.r * (1 - alpha)),
    g: Math.round(fg.g * alpha + bg.g * (1 - alpha)),
    b: Math.round(fg.b * alpha + bg.b * (1 - alpha)),
  };
}

function medianChannel(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function pixelAt(source: PixelSource, x: number, y: number): Rgb {
  const cx = Math.max(0, Math.min(source.width - 1, x));
  const cy = Math.max(0, Math.min(source.height - 1, y));
  const i = (cy * source.width + cx) * source.channels;
  return { r: source.data[i], g: source.data[i + 1], b: source.data[i + 2] };
}

function medianRgb(source: PixelSource, rect: Rect): Rgb {
  const reds: number[] = [];
  const greens: number[] = [];
  const blues: number[] = [];
  const width = Math.max(1, rect.right - rect.left);
  const height = Math.max(1, rect.bottom - rect.top);
  const stride = Math.max(1, Math.floor(Math.max(width, height) / 24));
  for (let y = Math.max(0, rect.top); y < Math.min(source.height, rect.bottom); y += stride) {
    for (let x = Math.max(0, rect.left); x < Math.min(source.width, rect.right); x += stride) {
      const color = pixelAt(source, x, y);
      reds.push(color.r);
      greens.push(color.g);
      blues.push(color.b);
    }
  }
  return { r: medianChannel(reds), g: medianChannel(greens), b: medianChannel(blues) };
}

function inkForLuma(luma: number, split: number): { primary: InkChoice; alternate: InkChoice } {
  const dark: InkChoice = { color: INK, softAlpha: 0.72 };
  const light: InkChoice = { color: PAPER, softAlpha: 0.78 };
  return luma >= split ? { primary: dark, alternate: light } : { primary: light, alternate: dark };
}

function runsFrom(
  laid: LaidRun[],
  originX: number,
  originY: number,
  ink: InkChoice,
): Run[] {
  return laid.map((run) => ({
    role: run.role,
    text: run.text,
    x: originX + (run.dx ?? 0),
    baseline: originY + run.top + run.fontSize,
    fontSize: run.fontSize,
    weight: run.weight,
    trackingEm: run.trackingEm,
    color: ink.color,
    alpha: run.role === "title" ? 1 : ink.softAlpha,
    align: "left" as const,
    contrastMin: run.contrastMin,
  }));
}

function runBounds(run: Run, shaped: ShapedGlyph[]): Rect | null {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  let x = run.x;
  for (const glyph of shaped) {
    if (glyph.face) {
      const box = glyph.face.font.getPath(glyph.ch, x, run.baseline, run.fontSize).getBoundingBox();
      if (Number.isFinite(box.x1) && box.x2 > box.x1) {
        left = Math.min(left, box.x1);
        top = Math.min(top, box.y1);
        right = Math.max(right, box.x2);
        bottom = Math.max(bottom, box.y2);
      }
    }
    x += glyph.width;
  }
  if (!Number.isFinite(left)) return null;
  return { left: Math.floor(left), top: Math.floor(top), right: Math.ceil(right), bottom: Math.ceil(bottom) };
}

function shapedBounds(runs: Run[], language: PosterLanguage): Rect | null {
  let left = Infinity;
  let top = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const run of runs) {
    const shaped = shapePosterText(run.text, run.fontSize, run.weight, run.trackingEm, language);
    const bounds = runBounds(run, shaped);
    if (!bounds) throw new Error("caption_glyphs_missing");
    left = Math.min(left, bounds.left);
    top = Math.min(top, bounds.top);
    right = Math.max(right, bounds.right);
    bottom = Math.max(bottom, bounds.bottom);
  }
  if (!Number.isFinite(left)) return null;
  return { left, top, right, bottom };
}

function expand(rect: Rect, pad: number, width: number, height: number): Rect {
  return {
    left: Math.max(0, rect.left - pad),
    top: Math.max(0, rect.top - pad),
    right: Math.min(width, rect.right + pad),
    bottom: Math.min(height, rect.bottom + pad),
  };
}

function glyphBox(glyph: ShapedGlyph, x: number, run: Run): Rect | null {
  if (!glyph.face) return null;
  const box = glyph.face.font.getPath(glyph.ch, x, run.baseline, run.fontSize).getBoundingBox();
  if (!Number.isFinite(box.x1) || box.x2 <= box.x1) return null;
  return { left: Math.floor(box.x1), top: Math.floor(box.y1), right: Math.ceil(box.x2), bottom: Math.ceil(box.y2) };
}

function inkContrast(color: string, alpha: number, bg: Rgb): number {
  return contrastRatio(blend(hexToRgb(color), bg, alpha), bg);
}

function contrastsPass(runs: Run[], source: PixelSource, language: PosterLanguage, scrim: Scrim | null): boolean {
  for (const run of runs) {
    const shaped = shapePosterText(run.text, run.fontSize, run.weight, run.trackingEm, language);
    if (run.glyphColors && run.glyphColors.length === shaped.length) {
      let x = run.x;
      for (let index = 0; index < shaped.length; index += 1) {
        const bounds = glyphBox(shaped[index], x, run);
        x += shaped[index].width;
        if (!bounds) continue;
        const sampled = medianRgb(source, bounds);
        const bg = scrim ? blend(hexToRgb(scrim.color), sampled, scrim.alpha) : sampled;
        if (inkContrast(run.glyphColors[index], run.alpha, bg) < run.contrastMin) return false;
      }
      continue;
    }
    const bounds = runBounds(run, shaped);
    if (!bounds) throw new Error("caption_glyphs_missing");
    const sampled = medianRgb(source, bounds);
    const bg = scrim ? blend(hexToRgb(scrim.color), sampled, scrim.alpha) : sampled;
    const fg = blend(hexToRgb(run.color), bg, run.alpha);
    if (contrastRatio(fg, bg) < run.contrastMin) return false;
  }
  return true;
}

function minContrast(runs: Run[], source: PixelSource, language: PosterLanguage): number {
  let lowest = Infinity;
  for (const run of runs) {
    const shaped = shapePosterText(run.text, run.fontSize, run.weight, run.trackingEm, language);
    const bounds = runBounds(run, shaped);
    if (!bounds) throw new Error("caption_glyphs_missing");
    const bg = medianRgb(source, bounds);
    const fg = blend(hexToRgb(run.color), bg, run.alpha);
    lowest = Math.min(lowest, contrastRatio(fg, bg));
  }
  return lowest;
}

function lumaOf(color: Rgb): number {
  return 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
}

/** Each bottom selling point takes the ink that reads on the ground under that point. */
function recolorPointColumns(runs: Run[], source: PixelSource, language: PosterLanguage): Run[] {
  const groups = new Map<number, Run[]>();
  for (const run of runs) {
    if (run.role !== "tagEn" && run.role !== "tagCn") continue;
    const key = Math.round(run.x);
    const group = groups.get(key) ?? [];
    group.push(run);
    groups.set(key, group);
  }
  if (groups.size === 0) return runs;
  const colors = new Map<number, string>();
  for (const [key, group] of groups) {
    const bounds = shapedBounds(group, language);
    const sampled = bounds ? medianRgb(source, bounds) : { r: 128, g: 128, b: 128 };
    const choice = inkForLuma(lumaOf(sampled), 140);
    const primary = group.map((run) => ({ ...run, color: choice.primary.color, alpha: 1 }));
    if (contrastsPass(primary, source, language, null)) {
      colors.set(key, choice.primary.color);
      continue;
    }
    const alternate = group.map((run) => ({ ...run, color: choice.alternate.color, alpha: 1 }));
    if (contrastsPass(alternate, source, language, null)) {
      colors.set(key, choice.alternate.color);
      continue;
    }
    colors.set(
      key,
      minContrast(alternate, source, language) > minContrast(primary, source, language)
        ? choice.alternate.color
        : choice.primary.color,
    );
  }
  return runs.map((run) => {
    if (run.role !== "tagEn" && run.role !== "tagCn") return run;
    const color = colors.get(Math.round(run.x));
    return color ? { ...run, color, alpha: 1 } : run;
  });
}

function inkForGround(bg: Rgb, contrastMin: number): string {
  const dark = inkContrast(INK, 1, bg);
  const light = inkContrast(PAPER, 1, bg);
  if (dark >= contrastMin && dark >= light) return INK;
  if (light >= contrastMin) return PAPER;
  return dark >= light ? INK : PAPER;
}

/** A title line that crosses skin and hair takes ink from the ground under each character. */
function recolorTitleGlyphs(runs: Run[], source: PixelSource, language: PosterLanguage): Run[] {
  return runs.map((run) => {
    if (run.role !== "title" && run.role !== "dek") return run;
    const shaped = shapePosterText(run.text, run.fontSize, run.weight, run.trackingEm, language);
    const colors: string[] = [];
    let x = run.x;
    for (const glyph of shaped) {
      const bounds = glyphBox(glyph, x, run);
      x += glyph.width;
      colors.push(bounds ? inkForGround(medianRgb(source, bounds), run.contrastMin) : run.color);
    }
    const unique = new Set(colors.filter((_, index) => shaped[index]?.face));
    if (unique.size <= 1) {
      const color = [...unique][0] ?? run.color;
      return { ...run, color, alpha: 1, glyphColors: undefined };
    }
    return { ...run, color: colors.find((color, index) => shaped[index]?.face) ?? run.color, alpha: 1, glyphColors: colors };
  });
}

function stackMetrics(runs: Run[]): PosterComposeResult["stack"] {
  const top = (role: PosterRole) => {
    const run = runs.find((item) => item.role === role);
    return run ? run.baseline - run.fontSize : null;
  };
  return { titleTop: top("title"), dekTop: top("dek"), tagTop: top("tagEn") };
}

function svgFor(runs: Run[], width: number, height: number, language: PosterLanguage): Buffer {
  const paths: string[] = [];
  for (const run of runs) {
    const shaped = shapePosterText(run.text, run.fontSize, run.weight, run.trackingEm, language);
    const commands: string[] = [];
    let synthetic = false;
    let x = run.x;
    for (const glyph of shaped) {
      if (glyph.face) {
        const glyphPath = glyph.face.font.getPath(glyph.ch, x, run.baseline, run.fontSize);
        const data = commandsToPath(glyphPath.commands ?? []);
        if (!data.trim()) throw new Error("caption_glyphs_missing");
        commands.push(data);
        if (glyph.syntheticBold) synthetic = true;
      }
      x += glyph.width;
    }
    if (commands.length === 0) throw new Error("caption_glyphs_missing");
    if (run.glyphColors && run.glyphColors.length === shaped.length) {
      let glyphX = run.x;
      shaped.forEach((glyph, index) => {
        if (glyph.face) {
          const glyphPath = glyph.face.font.getPath(glyph.ch, glyphX, run.baseline, run.fontSize);
          const data = commandsToPath(glyphPath.commands ?? []);
          if (!data.trim()) throw new Error("caption_glyphs_missing");
          const color = run.glyphColors?.[index] ?? run.color;
          const rgb = hexToRgb(color);
          const fill = run.alpha >= 0.999 ? color : `rgba(${rgb.r},${rgb.g},${rgb.b},${run.alpha})`;
          const stroke = glyph.syntheticBold
            ? ` stroke="${fill}" stroke-width="${Math.max(0.6, run.fontSize * 0.03).toFixed(2)}" stroke-linejoin="round"`
            : "";
          paths.push(`<path d="${data}" fill="${fill}"${stroke}/>`);
        }
        glyphX += glyph.width;
      });
      continue;
    }
    const rgb = hexToRgb(run.color);
    const fill = run.alpha >= 0.999 ? run.color : `rgba(${rgb.r},${rgb.g},${rgb.b},${run.alpha})`;
    const stroke = synthetic
      ? ` stroke="${fill}" stroke-width="${Math.max(0.6, run.fontSize * 0.03).toFixed(2)}" stroke-linejoin="round"`
      : "";
    paths.push(`<path d="${commands.join(" ")}" fill="${fill}"${stroke}/>`);
  }
  return Buffer.from(
    `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">${paths.join("")}</svg>`,
  );
}

async function renderPlan(photo: Buffer, plan: Plan, language: PosterLanguage): Promise<Buffer> {
  const layers: sharp.OverlayOptions[] = [];
  if (plan.plate && plan.plateBox && plan.plateBox.width > 0 && plan.plateBox.height > 0) {
    const rect = await sharp({
      create: {
        width: plan.plateBox.width,
        height: plan.plateBox.height,
        channels: 3,
        background: hexToRgb(plan.plate),
      },
    }).png().toBuffer();
    layers.push({ input: rect, left: plan.plateBox.left, top: plan.plateBox.top });
  }
  if (plan.scrim && plan.scrim.width > 0 && plan.scrim.height > 0) {
    const color = hexToRgb(plan.scrim.color);
    const veil = await sharp({
      create: {
        width: plan.scrim.width,
        height: plan.scrim.height,
        channels: 4,
        background: { ...color, alpha: plan.scrim.alpha },
      },
    }).png().toBuffer();
    layers.push({ input: veil, left: plan.scrim.left, top: plan.scrim.top });
  }
  if (plan.runs.length > 0) {
    layers.push({ input: svgFor(plan.runs, plan.canvas.width, plan.canvas.height, language), top: 0, left: 0 });
  }
  return sharp(photo).composite(layers).png().toBuffer();
}

interface InSceneAttempt {
  plan: Plan | null;
  placeable: number;
  personBlocked: number;
  sawProduct: boolean;
  sawContrast: boolean;
  sawFit: boolean;
}

function tryInScene(
  copy: PosterCopy,
  source: PixelSource,
  language: PosterLanguage,
  config: QuietZoneConfig,
  field: ReturnType<typeof prepareQuietField>,
  people: PersonHit,
  ratio: BandRatio,
): InSceneAttempt {
  const shortSide = Math.min(source.width, source.height);
  const inner = Math.max(px(12, shortSide), 0.012 * shortSide);
  const collisionPad = Math.max(px(8, shortSide), 0.01 * shortSide);
  const scrimPad = px(16, shortSide);
  const attempt: InSceneAttempt = {
    plan: null,
    placeable: 0,
    personBlocked: 0,
    sawProduct: false,
    sawContrast: false,
    sawFit: false,
  };
  for (const rect of field.search.rects) {
    const maxWidth = rect.w - inner * 2;
    const maxHeight = rect.h - inner * 2;
    if (maxWidth < px(40, shortSide) || maxHeight < px(44, shortSide)) {
      attempt.sawFit = true;
      continue;
    }
    const fitted = fitStack(copy, {
      shortSide,
      maxWidth,
      maxHeight,
      titleSteps: INSCENE_TITLE_STEPS[ratio],
      language,
    });
    if (!fitted) {
      attempt.sawFit = true;
      continue;
    }
    attempt.placeable += 1;
    const originX = rect.x + inner;
    const originY = rect.y + inner;
    const inks = inkForLuma(rect.lumMedian, config.lumInkSplit);
    const placed = runsFrom(fitted.stack.runs, originX, originY, inks.primary);
    const bounds = shapedBounds(placed, language);
    if (!bounds) {
      attempt.sawFit = true;
      continue;
    }
    const hitBox = expand(bounds, collisionPad, source.width, source.height);
    if (field.fractionIn(hitBox) > config.collisionFracMax) {
      attempt.sawProduct = true;
      continue;
    }
    if (intersectsPerson(hitBox, people.boxes)) {
      attempt.personBlocked += 1;
      continue;
    }
    const accept = (runs: Run[], scrim: Scrim | null): Plan => ({
      template: "A",
      placement: "inscene",
      fallback: null,
      canvas: { width: source.width, height: source.height },
      plate: null,
      plateBox: null,
      scrim,
      runs,
      bandHeight: 0,
    });
    if (contrastsPass(placed, source, language, null)) {
      attempt.plan = accept(placed, null);
      return attempt;
    }
    const swapped = runsFrom(fitted.stack.runs, originX, originY, inks.alternate);
    if (contrastsPass(swapped, source, language, null)) {
      attempt.plan = accept(swapped, null);
      return attempt;
    }
    const scrimRect = expand(bounds, scrimPad, source.width, source.height);
    const scrimWidth = Math.max(0, scrimRect.right - scrimRect.left);
    const scrimHeight = Math.max(0, scrimRect.bottom - scrimRect.top);
    const scrimArea = scrimWidth * scrimHeight;
    const lightField = rect.lumMedian >= config.lumInkSplit;
    const scrim: Scrim = {
      left: scrimRect.left,
      top: scrimRect.top,
      width: scrimWidth,
      height: scrimHeight,
      color: lightField ? PAPER : INK_FIELD,
      alpha: SCRIM_ALPHA,
    };
    // The veil matches the field: paper under dark ink, ink-field under light ink.
    const scrimRuns = placed;
    if (scrimArea > 0 && scrimArea <= 0.12 * source.width * source.height && contrastsPass(scrimRuns, source, language, scrim)) {
      attempt.plan = accept(scrimRuns, scrim);
      return attempt;
    }
    attempt.sawContrast = true;
  }
  return attempt;
}

function resultFrom(job: PosterJob, plan: Plan, buffer: Buffer): PosterComposeResult {
  return {
    buffer,
    template: plan.template,
    requested: job.template,
    fallback: plan.fallback,
    placement: plan.placement,
    market: job.market,
    copy: job.copy,
    canvas: plan.canvas,
    photo: { left: 0, top: 0, width: plan.canvas.width, height: plan.canvas.height },
    bandHeight: plan.bandHeight,
    plinthHeight: 0,
    masthead: 0,
    painted: plan.runs.map((run) => ({ role: run.role, text: run.text })),
    stack: stackMetrics(plan.runs),
  };
}

const OPEN_WINDOWS = [
  { w: 0.46, h: 0.24 },
  { w: 0.36, h: 0.32 },
  { w: 0.32, h: 0.4 },
  { w: 0.5, h: 0.28 },
  { w: 0.78, h: 0.55 },
  { w: 0.9, h: 0.7 },
];

function frameEdgeMean(source: PixelSource): number {
  let sum = 0;
  let count = 0;
  const step = Math.max(4, Math.floor(Math.min(source.width, source.height) / 48));
  for (let y = step; y < source.height - step; y += step) {
    for (let x = step; x < source.width - step; x += step) {
      const at = (px: number, py: number) => {
        const i = (py * source.width + px) * source.channels;
        return (source.data[i] + source.data[i + 1] + source.data[i + 2]) / 3;
      };
      sum += Math.hypot(at(x + 1, y) - at(x, y), at(x, y + 1) - at(x, y));
      count += 1;
    }
  }
  return count ? sum / count : 0;
}

function faceZones(people: PersonHit, width: number, height: number): Rect[] {
  return people.boxes.map((box) => {
    const boxWidth = Math.max(1, box.right - box.left);
    const boxHeight = Math.max(1, box.bottom - box.top);
    if (boxWidth * boxHeight > 0.7 * width * height) {
      // Close-up portraits put the cheek on the left edge. Keep the top-left
      // corner free so a feet shot can still letter above the legs.
      return {
        left: width * 0.02,
        top: height * 0.16,
        right: width * 0.72,
        bottom: height * 0.70,
      };
    }
    const inset = boxWidth * 0.1;
    return {
      left: box.left + inset,
      top: box.top,
      right: box.right - inset,
      bottom: box.top + boxHeight * 0.42,
    };
  });
}

function overlapFraction(text: Rect, block: Rect): number {
  const width = Math.min(text.right, block.right) - Math.max(text.left, block.left);
  const height = Math.min(text.bottom, block.bottom) - Math.max(text.top, block.top);
  if (width <= 0 || height <= 0) return 0;
  const area = Math.max(1, (text.right - text.left) * (text.bottom - text.top));
  return (width * height) / area;
}

/**
 * Full copy in a smooth part of the photo.
 * No bottom band. Nothing is shortened. A face zone is left clear.
 */
function regionStats(source: PixelSource, x0: number, y0: number, width: number, height: number): { edge: number; luma: number } {
  let edge = 0;
  let luma = 0;
  let count = 0;
  const x1 = Math.min(source.width - 2, x0 + width);
  const y1 = Math.min(source.height - 2, y0 + height);
  for (let y = Math.max(1, y0); y < y1; y += 3) {
    for (let x = Math.max(1, x0); x < x1; x += 3) {
      const at = (px: number, py: number) => {
        const i = (py * source.width + px) * source.channels;
        return (source.data[i] + source.data[i + 1] + source.data[i + 2]) / 3;
      };
      const here = at(x, y);
      edge += Math.hypot(at(x + 1, y) - here, at(x, y + 1) - here);
      luma += here;
      count += 1;
    }
  }
  return { edge: count ? edge / count : 99, luma: count ? luma / count : 128 };
}

/** Quiet corners are where detail type belongs, ahead of a smooth patch on the subject. */
function cornerOpenRects(source: PixelSource): QuietRect[] {
  const width = Math.round(source.width * 0.72);
  const height = Math.round(source.height * 0.4);
  const spots = [
    [20, 20],
    [source.width - width - 20, 20],
    [20, source.height - height - 20],
    [source.width - width - 20, source.height - height - 20],
  ];
  const rects: QuietRect[] = [];
  for (const [x, y] of spots) {
    if (x < 0 || y < 0) continue;
    const stats = regionStats(source, x, y, width, height);
    if (stats.edge > 10) continue;
    rects.push({
      x, y, w: width, h: height,
      score: 1,
      productFrac: 0,
      edgeMean: Math.max(0, stats.edge - 2),
      lumStd: 0,
      lumMedian: stats.luma,
    });
  }
  const frame = regionStats(source, 16, 16, Math.max(1, source.width - 32), Math.max(1, source.height - 32));
  if (frame.edge < 6) {
    rects.push({
      x: 16,
      y: 16,
      w: Math.max(1, source.width - 32),
      h: Math.max(1, source.height - 32),
      score: 2,
      productFrac: 0,
      edgeMean: frame.edge,
      lumStd: 0,
      lumMedian: frame.luma,
    });
  }
  const bandH = Math.round(source.height * 0.42);
  for (const y of [16, Math.max(16, source.height - bandH - 16)]) {
    const stats = regionStats(source, 16, y, Math.max(1, source.width - 32), bandH);
    if (stats.edge > 10) continue;
    rects.push({
      x: 16,
      y,
      w: Math.max(1, source.width - 32),
      h: bandH,
      score: 1,
      productFrac: 0,
      edgeMean: stats.edge,
      lumStd: 0,
      lumMedian: stats.luma,
    });
  }
  const footH = Math.round(source.height * 0.22);
  const footY = Math.max(16, source.height - footH - 16);
  const foot = regionStats(source, 16, footY, Math.max(1, source.width - 32), footH);
  rects.push({
    x: 16,
    y: footY,
    w: Math.max(1, source.width - 32),
    h: footH,
    score: 1,
    productFrac: 0,
    edgeMean: foot.edge,
    lumStd: 0,
    lumMedian: foot.luma,
  });
  return rects;
}

function placeDetailCopy(
  copy: PosterCopy,
  source: PixelSource,
  language: PosterLanguage,
  people: PersonHit,
): Plan | null {
  const shortSide = Math.min(source.width, source.height);
  const inner = Math.max(px(14, shortSide), 0.016 * shortSide);
  const open = prepareQuietField(source, resolveQuietZoneConfig({
    productFracMax: 1,
    edgeMeanMax: 22,
    lumStdMax: 70,
    minWidthFracOfS: 0.26,
    minWidthFracOfW: 0.26,
    minHeightFrac: 0.18,
    windows: OPEN_WINDOWS,
    maxCandidates: 16,
  }));
  const rects = [...cornerOpenRects(source), ...open.search.rects]
    .sort((a, b) => a.edgeMean - b.edgeMean || (b.w * b.h) - (a.w * a.h));
  const faces = faceZones(people, source.width, source.height);
  const frameEdge = frameEdgeMean(source);
  const personFills = people.boxes.some((box) => (box.right - box.left) * (box.bottom - box.top) > 0.8 * source.width * source.height);
  const titleCopy: PosterCopy = { series: "", title: copy.title, dek: copy.dek, tags: [] };
  const pointCopy: PosterCopy = { series: "", title: "", dek: "", tags: copy.tags };
  const wantsTitle = Boolean(copy.title || copy.dek);
  const wantsPoints = copy.tags.some((tag) => tag.en || tag.cn);

  const stackGap = Math.max(12, Math.round(px(16, shortSide)));
  const placeBlock = (block: PosterCopy, prefer: "top" | "bottom", avoid: Rect | null, keepAbove: Rect | null = null) => {
    const ordered = [...rects].sort((a, b) => prefer === "bottom" ? (b.y + b.h) - (a.y + a.h) : a.y - b.y);
    for (const rect of ordered) {
      if (personFills && !(rect.edgeMean + 1.5 < frameEdge * 0.85)) continue;
      const maxWidth = rect.w - inner * 2;
      const maxHeight = rect.h - inner * 2;
      let laid = layoutCompleteStack(block, maxWidth, maxHeight, shortSide, language);
      if (!laid) continue;
      const choice = inkForLuma(rect.lumMedian, 140);
      const inks = {
        primary: { color: choice.primary.color, softAlpha: 1 },
        alternate: { color: choice.alternate.color, softAlpha: 1 },
      };
      const widthOf = (stack: NonNullable<typeof laid>) => Math.max(...stack.runs.map((run) => {
        const shaped = shapePosterText(run.text, run.fontSize, run.weight, run.trackingEm, language);
        return (run.dx ?? 0) + shaped.reduce((sum, glyph) => sum + glyph.width, 0);
      }));
      let stackWidth = widthOf(laid);
      // A close-up face leaves a side strip. Shrink a long title to that strip
      // instead of dropping the line or covering the face.
      if (faces.length > 0 && block.tags.length === 0) {
        const beside = Math.max(
          0,
          ...faces.map((face) => Math.max(face.left - 12, source.width - 12 - face.right)),
        );
        if (beside > 48 && stackWidth > beside) {
          const tighter = layoutCompleteStack(block, Math.min(maxWidth, beside), maxHeight, shortSide, language);
          if (tighter) {
            laid = tighter;
            stackWidth = widthOf(laid);
          }
        }
      }
      const spots = [
        [rect.x + inner, rect.y + inner],
        [rect.x + rect.w - inner - stackWidth, rect.y + inner],
        [rect.x + inner, rect.y + rect.h - inner - laid.height],
        [rect.x + rect.w - inner - stackWidth, rect.y + rect.h - inner - laid.height],
      ].map(([x, y]) => ({
        x: Math.max(12, Math.min(x, source.width - stackWidth - 12)),
        y: Math.max(12, Math.min(y, source.height - laid.height - 12)),
      }));
      spots.sort((a, b) => prefer === "bottom" ? b.y - a.y : a.y - b.y);
      for (const spot of spots) {
        const placed = runsFrom(laid.runs, spot.x, spot.y, inks.primary);
        let bounds: Rect | null;
        try {
          bounds = shapedBounds(placed, language);
        } catch (error) {
          if (error instanceof Error && error.message === "caption_glyphs_missing") throw error;
          continue;
        }
        if (!bounds) continue;
        if (avoid && (overlapFraction(bounds, avoid) > 0.02 || overlapFraction(avoid, bounds) > 0.02)) continue;
        if (keepAbove && bounds.bottom + stackGap > keepAbove.top) continue;
        if (faces.some((face) => overlapFraction(bounds, face) > 0.12)) continue;
        const colored = recolorTitleGlyphs(recolorPointColumns(placed, source, language), source, language);
        if (contrastsPass(colored, source, language, null)) {
          return { runs: colored, bounds, scrim: null as Scrim | null, fallback: null as Plan["fallback"] };
        }
        const swapped = recolorTitleGlyphs(
          recolorPointColumns(runsFrom(laid.runs, spot.x, spot.y, inks.alternate), source, language),
          source,
          language,
        );
        if (contrastsPass(swapped, source, language, null)) {
          return { runs: swapped, bounds, scrim: null as Scrim | null, fallback: "contrast" as Plan["fallback"] };
        }
        return { runs: colored, bounds, scrim: null as Scrim | null, fallback: "contrast" as Plan["fallback"] };
      }
    }
    return null;
  };

  // Points stay on the bottom row. The title stack sits above them, including
  // when a face forces that stack down from the top of an in-use frame.
  const pointPlace = wantsPoints ? placeBlock(pointCopy, "bottom", null) : null;
  if (wantsPoints && !pointPlace) return null;
  const titlePlace = wantsTitle
    ? placeBlock(titleCopy, "top", pointPlace?.bounds ?? null, pointPlace?.bounds ?? null)
    : null;
  if (wantsTitle && !titlePlace) return null;
  if (titlePlace && pointPlace && titlePlace.bounds.bottom + stackGap > pointPlace.bounds.top) return null;
  const runs = [...(titlePlace?.runs ?? []), ...(pointPlace?.runs ?? [])];
  if (runs.length === 0) return null;
  const scrims = [titlePlace?.scrim, pointPlace?.scrim].filter((item): item is Scrim => Boolean(item));
  let scrim: Scrim | null = null;
  if (scrims.length === 1) scrim = scrims[0];
  if (scrims.length === 2) {
    const left = Math.min(scrims[0].left, scrims[1].left);
    const top = Math.min(scrims[0].top, scrims[1].top);
    const right = Math.max(scrims[0].left + scrims[0].width, scrims[1].left + scrims[1].width);
    const bottom = Math.max(scrims[0].top + scrims[0].height, scrims[1].top + scrims[1].height);
    scrim = { left, top, width: right - left, height: bottom - top, color: scrims[0].color, alpha: scrims[0].alpha };
  }
  return {
    template: "A",
    placement: "inscene",
    fallback: titlePlace?.fallback ?? pointPlace?.fallback ?? null,
    canvas: { width: source.width, height: source.height },
    plate: null,
    plateBox: null,
    scrim,
    runs,
    bandHeight: 0,
  };
}

/**
 * Draw type on the source frame.
 * Detail images keep the full copy in open space: two title lines stay apart,
 * points stay whole, and no bottom band is added. A face is left clear.
 * 核心卖点 keeps its own in-scene rule and never grows a band.
 * Returns null when there is nothing to letter, or when an in-use frame has a
 * person and no open space that stays off the face. Throws caption_glyphs_missing
 * instead of painting a .notdef box.
 */
export async function composePoster(
  image: Buffer,
  job: PosterJob,
  options?: PosterComposeOptions,
): Promise<PosterComposeResult | null> {
  if (!posterHasType(job.copy)) return null;
  if (job.shotKey === "brand_story" || job.shotKey === "gift_accessory") return null;
  const oriented = await sharp(image).rotate().png().toBuffer();
  const { data, info } = await sharp(oriented).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const source: PixelSource = { data, width: info.width, height: info.height, channels: info.channels };
  let people: PersonHit = { present: false, boxes: [], detector: "ssdlite" };
  if (job.shotKey === "in_use") {
    const detect = options?.detectPeople ?? detectPeople;
    people = await detect(source);
  }
  const openPlan = placeDetailCopy(job.copy, source, job.market, people);
  if (!openPlan) {
    if (job.shotKey === "in_use" && people.present) return null;
    throw new Error("poster_overlay_failed");
  }
  const openBuffer = await renderPlan(oriented, openPlan, job.market);
  return resultFrom(job, openPlan, openBuffer);
}
