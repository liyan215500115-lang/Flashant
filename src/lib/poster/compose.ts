import sharp from "sharp";
import { layoutCompactBand, type BandRatio } from "@/lib/poster/compact-band";
import {
  posterHasType,
  type PosterCopy,
  type PosterJob,
  type PosterTemplateChoice,
} from "@/lib/poster/copy";
import { shapePosterText, type PosterWeight, type ShapedGlyph } from "@/lib/poster/fonts";
import type { PosterLanguage } from "@/lib/poster/options";
import {
  detectPeople,
  intersectsPerson,
  inUseSkipReason,
  type PersonDetector,
  type PersonHit,
} from "@/lib/poster/person-detect";
import {
  prepareQuietField,
  resolveQuietZoneConfig,
  type PixelSource,
  type QuietZoneConfig,
} from "@/lib/poster/quiet-zone";
import { fitStack, px, type LaidRun, type PosterRole } from "@/lib/poster/typography";

export type PosterTemplate = "A" | "B" | "C";
export type FrameRatio = "portrait" | "square" | "landscape";
export type PosterPlacement = "inscene" | "compact";

const INK = "#2A241C";
const PAPER = "#F3EEE6";
const PAPER_DEEP = "#E8E0D4";
const INK_FIELD = "#201B16";
/** Spec §5: alpha at most 0.28. 71/255 stays under that cap. */
const SCRIM_ALPHA = 71 / 255;

const INSCENE_TITLE_STEPS: Record<BandRatio, readonly number[]> = {
  square: [64, 56, 48, 44],
  portrait_34: [72, 64, 56, 48, 44],
  landscape_43: [56, 48, 44],
  portrait_916: [56, 48, 44],
};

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

function edgeLuma(source: PixelSource): number {
  const samples: number[] = [];
  const step = Math.max(1, Math.floor(Math.max(source.width, source.height) / 80));
  const push = (x: number, y: number) => {
    const color = pixelAt(source, x, y);
    samples.push((color.r + color.g + color.b) / 3);
  };
  for (let x = 0; x < source.width; x += step) {
    push(x, 0);
    push(x, source.height - 1);
  }
  for (let y = 0; y < source.height; y += step) {
    push(0, y);
    push(source.width - 1, y);
  }
  return medianChannel(samples);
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
    x: originX,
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

function contrastsPass(runs: Run[], source: PixelSource, language: PosterLanguage, scrim: Scrim | null): boolean {
  for (const run of runs) {
    const shaped = shapePosterText(run.text, run.fontSize, run.weight, run.trackingEm, language);
    const bounds = runBounds(run, shaped);
    if (!bounds) throw new Error("caption_glyphs_missing");
    const sampled = medianRgb(source, bounds);
    const bg = scrim ? blend(hexToRgb(scrim.color), sampled, scrim.alpha) : sampled;
    const fg = blend(hexToRgb(run.color), bg, run.alpha);
    if (contrastRatio(fg, bg) < run.contrastMin) return false;
  }
  return true;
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
        const data = glyph.face.font.getPath(glyph.ch, x, run.baseline, run.fontSize).toPathData(1);
        if (!data.trim()) throw new Error("caption_glyphs_missing");
        commands.push(data);
        if (glyph.syntheticBold) synthetic = true;
      }
      x += glyph.width;
    }
    if (commands.length === 0) throw new Error("caption_glyphs_missing");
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

function fallbackReason(attempt: InSceneAttempt, quietCount: number): PosterComposeResult["fallback"] {
  if (quietCount === 0) return "quiet_zone";
  if (attempt.sawContrast) return "contrast";
  if (attempt.sawProduct) return "collision";
  return "fit";
}

function compactPlan(
  copy: PosterCopy,
  source: PixelSource,
  language: PosterLanguage,
  fallback: PosterComposeResult["fallback"],
): Plan | null {
  const laid = layoutCompactBand(copy, source.width, source.height, language);
  if (!laid) return null;
  const light = edgeLuma(source) >= 150;
  const plate = light ? PAPER_DEEP : INK_FIELD;
  const ink: InkChoice = light ? { color: INK, softAlpha: 0.72 } : { color: PAPER, softAlpha: 0.78 };
  return {
    template: "B",
    placement: "compact",
    fallback,
    canvas: { width: source.width, height: source.height },
    plate,
    plateBox: laid.band > 0 ? { left: 0, top: laid.originY, width: source.width, height: laid.band } : null,
    scrim: null,
    runs: runsFrom(laid.runs, laid.padX, laid.originY + laid.padY, ink),
    bandHeight: laid.band,
  };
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

/**
 * Draw poster type on the source frame.
 * In-scene type is the main path. The compact band runs only when no quiet
 * zone survives contrast and collision. in_use with a detected person skips
 * the frame instead of falling back to that band when §6.3 says to skip.
 * The canvas stays the selected frame: no side column, no top rail.
 * Returns null when there is nothing to letter. Throws caption_glyphs_missing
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
  const config = resolveQuietZoneConfig(options?.quietZone);
  const field = prepareQuietField(source, config);
  const ratio = source.width / source.height;
  const band: BandRatio = Math.abs(ratio - 1) <= 0.08
    ? "square"
    : ratio > 1
      ? "landscape_43"
      : ratio <= 0.62
        ? "portrait_916"
        : "portrait_34";
  let people: PersonHit = { present: false, boxes: [], detector: "ssdlite" };
  if (job.shotKey === "in_use") {
    const detect = options?.detectPeople ?? detectPeople;
    people = await detect(source);
  }
  const attempt = tryInScene(job.copy, source, job.market, config, field, people, band);
  let plan = attempt.plan;
  if (!plan && job.shotKey === "in_use") {
    const skip = inUseSkipReason({
      hit: people,
      productFill: field.search.productFill,
      quietCount: field.search.rects.length,
      everyQuietCandidateHitPerson: attempt.placeable > 0 && attempt.personBlocked === attempt.placeable,
    });
    if (skip) return null;
  }
  if (!plan) {
    plan = compactPlan(job.copy, source, job.market, fallbackReason(attempt, field.search.rects.length));
  }
  if (!plan || plan.runs.length === 0) throw new Error("poster_overlay_failed");
  const buffer = await renderPlan(oriented, plan, job.market);
  return resultFrom(job, plan, buffer);
}
