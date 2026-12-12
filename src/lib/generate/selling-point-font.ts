import { readFileSync } from "fs";
import path from "path";
import { parse as parseFont } from "opentype.js";
import type { SellingPointLanguage } from "@/lib/generate/selling-point-copy";

/** A character with no real glyph is not a successful plate. */
export const CAPTION_GLYPHS_MISSING = "caption_glyphs_missing";

const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/u;

type Weight = "regular" | "bold";

interface LoadedFace {
  id: string;
  weight: Weight;
  font: {
    charToGlyph(text: string): { index: number };
    stringToGlyphs(text: string): Array<{ index: number }>;
    getAdvanceWidth(text: string, fontSize: number, options?: Record<string, unknown>): number;
    getPath(text: string, x: number, y: number, fontSize: number, options?: Record<string, unknown>): {
      commands: Array<Record<string, number | string>>;
      getBoundingBox(): { x1: number; y1: number; x2: number; y2: number };
    };
  };
}

export const FACE_FILES: Array<{ id: string; file: string; weight: Weight }> = [
  { id: "han", file: "source-han-serif/SourceHanSerifCN-Bold.otf", weight: "bold" },
  { id: "han", file: "source-han-serif/SourceHanSerifCN-Regular.otf", weight: "regular" },
  { id: "sans", file: "NotoSans-Bold.ttf", weight: "bold" },
  { id: "sans", file: "NotoSans-Regular.ttf", weight: "regular" },
  { id: "jp", file: "NotoSansJP-Bold.ttf", weight: "bold" },
  { id: "jp", file: "NotoSansJP-Regular.ttf", weight: "regular" },
  { id: "kr", file: "NotoSansKR-Bold.ttf", weight: "bold" },
  { id: "kr", file: "NotoSansKR-Regular.ttf", weight: "regular" },
  { id: "arab", file: "NotoNaskhArabic-Bold.ttf", weight: "bold" },
  { id: "arab", file: "NotoNaskhArabic-Regular.ttf", weight: "regular" },
];

const PREFERRED: Record<SellingPointLanguage, string[]> = {
  en: ["sans", "han"],
  de: ["sans", "han"],
  fr: ["sans", "han"],
  es: ["sans", "han"],
  it: ["sans", "han"],
  "pt-BR": ["sans", "han"],
  zh: ["han", "sans"],
  ja: ["jp", "han", "sans"],
  ko: ["kr", "han", "sans"],
  ar: ["arab", "sans"],
};

let loaded: LoadedFace[] | null = null;

function faces(): LoadedFace[] {
  if (loaded) return loaded;
  const dir = path.join(process.cwd(), "assets", "fonts");
  loaded = FACE_FILES.map((spec) => ({
    id: spec.id,
    weight: spec.weight,
    font: parseFont(readFileSync(path.join(dir, spec.file))) as unknown as LoadedFace["font"],
  }));
  return loaded;
}

function hasGlyph(face: LoadedFace, ch: string): boolean {
  return face.font.charToGlyph(ch).index > 0;
}

function pickFace(ch: string, weight: Weight, language: SellingPointLanguage): LoadedFace {
  const order = PREFERRED[language];
  const pool = faces().filter((face) => hasGlyph(face, ch));
  const preferred = pool.filter((face) => order.includes(face.id));
  const weighted = preferred.filter((face) => face.weight === weight);
  const chosen = weighted[0] ?? preferred[0] ?? pool.find((face) => face.weight === weight) ?? pool[0];
  if (!chosen) throw new Error(CAPTION_GLYPHS_MISSING);
  return chosen;
}

/** opentype.js toPathData can emit NaN for finite Source Han and Naskh contours. */
export function commandsToPath(commands: Array<Record<string, number | string>>): string {
  const n = (value: number | string | undefined): string | null => {
    if (typeof value !== "number" || !Number.isFinite(value)) return null;
    const rounded = Math.round(value * 10) / 10;
    return Object.is(rounded, -0) ? "0" : String(rounded);
  };
  let data = "";
  for (const command of commands) {
    const type = command.type;
    if (type === "M" || type === "L") {
      const x = n(command.x);
      const y = n(command.y);
      if (x && y) data += `${type}${x} ${y}`;
    } else if (type === "Q") {
      const x = n(command.x);
      const y = n(command.y);
      const x1 = n(command.x1);
      const y1 = n(command.y1);
      if (x && y && x1 && y1) data += `Q${x1} ${y1} ${x} ${y}`;
    } else if (type === "C") {
      const x = n(command.x);
      const y = n(command.y);
      const x1 = n(command.x1);
      const y1 = n(command.y1);
      const x2 = n(command.x2);
      const y2 = n(command.y2);
      if (x && y && x1 && y1 && x2 && y2) data += `C${x1} ${y1} ${x2} ${y2} ${x} ${y}`;
    } else if (type === "Z") {
      data += "Z";
    }
  }
  if (data.includes("NaN")) throw new Error(CAPTION_GLYPHS_MISSING);
  return data;
}

export interface DrawnLine {
  paths: string[];
  box: { x1: number; y1: number; x2: number; y2: number };
  /** Arabic lines are shaped and ordered right to left. */
  rtl: boolean;
}

function emptyBox(): DrawnLine["box"] {
  return { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity };
}

function includeBox(
  box: DrawnLine["box"],
  next: { x1: number; y1: number; x2: number; y2: number },
): void {
  if (!(next.x2 > next.x1 && next.y2 > next.y1)) return;
  box.x1 = Math.min(box.x1, next.x1);
  box.y1 = Math.min(box.y1, next.y1);
  box.x2 = Math.max(box.x2, next.x2);
  box.y2 = Math.max(box.y2, next.y2);
}

/**
 * Draw one selling-point line in the customer's language.
 * Arabic is one shaped run, right to left. Any missing glyph fails the line.
 */
export function drawSellingPointLine(
  text: string,
  size: number,
  weight: Weight,
  language: SellingPointLanguage,
  x: number,
  baseline: number,
  trackingEm = 0,
): DrawnLine {
  const rtl = ARABIC.test(text);
  if (rtl) {
    const face = faces().find((item) => item.id === "arab" && item.weight === weight)
      ?? faces().find((item) => item.id === "arab");
    if (!face) throw new Error(CAPTION_GLYPHS_MISSING);
    for (const ch of Array.from(text)) {
      if (/\s/u.test(ch)) continue;
      if (face.font.charToGlyph(ch).index === 0) throw new Error(CAPTION_GLYPHS_MISSING);
    }
    const shaped = face.font.stringToGlyphs(text);
    if (shaped.length === 0 || shaped.some((glyph) => glyph.index === 0)) {
      throw new Error(CAPTION_GLYPHS_MISSING);
    }
    const originX = Math.round(x);
    const originY = Math.round(baseline);
    const path = face.font.getPath(text, originX, originY, size, { letterSpacing: trackingEm });
    const data = commandsToPath(path.commands);
    if (!data.trim()) throw new Error(CAPTION_GLYPHS_MISSING);
    const bounds = path.getBoundingBox();
    return {
      paths: [data],
      rtl: true,
      box: { x1: bounds.x1, y1: bounds.y1, x2: bounds.x2, y2: bounds.y2 },
    };
  }

  const paths: string[] = [];
  const box = emptyBox();
  let cursor = x;
  const chars = Array.from(text);
  chars.forEach((ch, index) => {
    if (/\s/u.test(ch)) {
      const face = pickFace(" ", weight, language);
      cursor += face.font.getAdvanceWidth(" ", size);
      return;
    }
    const face = pickFace(ch, weight, language);
    const glyph = face.font.getPath(ch, Math.round(cursor), Math.round(baseline), size);
    const data = commandsToPath(glyph.commands);
    if (!data.trim()) throw new Error(CAPTION_GLYPHS_MISSING);
    paths.push(data);
    includeBox(box, glyph.getBoundingBox());
    cursor += face.font.getAdvanceWidth(ch, size);
    if (index < chars.length - 1) cursor += trackingEm * size;
  });
  if (!Number.isFinite(box.x1)) throw new Error(CAPTION_GLYPHS_MISSING);
  return { paths, rtl: false, box };
}
