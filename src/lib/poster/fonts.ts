import { existsSync, readFileSync } from "fs";
import path from "path";
import { parse as parseFont } from "opentype.js";
import { type PosterLanguage } from "@/lib/poster/options";

/**
 * Poster faces, in preference order.
 * Chinese poster lines, including Latin inside them, use Source Han Serif CN
 * only. A missing serif file fails closed. Chinese does not borrow Droid,
 * Noto Sans, or JP/KR glyphs. Japanese and Korean keep their Noto faces.
 */
export type PosterScript = "latn" | "hani" | "jpan" | "kore" | "arab";
export type PosterWeight = "regular" | "bold";

export interface FontFaceSpec {
  id: string;
  file: string;
  weight: PosterWeight;
  scripts: PosterScript[];
  optional?: boolean;
}

export const POSTER_FONT_FACES: FontFaceSpec[] = [
  { id: "source-han-serif-cn-bold", file: "source-han-serif/SourceHanSerifCN-Bold.otf", weight: "bold", scripts: ["latn", "hani"] },
  { id: "source-han-serif-cn-regular", file: "source-han-serif/SourceHanSerifCN-Regular.otf", weight: "regular", scripts: ["latn", "hani"] },
  { id: "noto-sans-bold", file: "NotoSans-Bold.ttf", weight: "bold", scripts: ["latn"] },
  { id: "noto-sans-regular", file: "NotoSans-Regular.ttf", weight: "regular", scripts: ["latn"] },
  { id: "noto-sans-jp-bold", file: "NotoSansJP-Bold.ttf", weight: "bold", scripts: ["jpan"] },
  { id: "noto-sans-jp-regular", file: "NotoSansJP-Regular.ttf", weight: "regular", scripts: ["jpan"] },
  { id: "noto-sans-kr-bold", file: "NotoSansKR-Bold.ttf", weight: "bold", scripts: ["kore"] },
  { id: "noto-sans-kr-regular", file: "NotoSansKR-Regular.ttf", weight: "regular", scripts: ["kore"] },
  { id: "droid-sans-fallback", file: "DroidSansFallbackFull.ttf", weight: "regular", scripts: ["hani", "jpan", "kore"] },
  { id: "noto-naskh-arabic-bold", file: "NotoNaskhArabic-Bold.ttf", weight: "bold", scripts: ["arab"] },
  { id: "noto-naskh-arabic-regular", file: "NotoNaskhArabic-Regular.ttf", weight: "regular", scripts: ["arab"] },
];

interface LoadedFace {
  spec: FontFaceSpec;
  font: {
    getPath(text: string, x: number, y: number, fontSize: number): {
      toPathData(decimalPlaces?: number): string;
      commands?: Array<Record<string, number | string>>;
      getBoundingBox(): { x1: number; y1: number; x2: number; y2: number };
    };
    getAdvanceWidth(text: string, fontSize: number): number;
    charToGlyph(text: string): { index: number };
  };
}

export interface ShapedGlyph {
  ch: string;
  face: LoadedFace | null;
  width: number;
  syntheticBold: boolean;
}

let cache: LoadedFace[] | null = null;

/**
 * Faces allowed for a language, in preference order.
 * zh uses Source Han Serif CN for every character in the line, including Latin.
 * en stays on Noto Sans. ja and ko keep their Noto faces and do not lend
 * glyphs to Chinese.
 */
export function faceIdsForLanguage(language: PosterLanguage): string[] {
  const latin = ["noto-sans-bold", "noto-sans-regular"];
  const arabic = ["noto-naskh-arabic-bold", "noto-naskh-arabic-regular"];
  if (language === "zh") return ["source-han-serif-cn-bold", "source-han-serif-cn-regular"];
  if (language === "ja") return [...latin, "noto-sans-jp-bold", "noto-sans-jp-regular", "droid-sans-fallback"];
  if (language === "ko") return [...latin, "noto-sans-kr-bold", "noto-sans-kr-regular", "droid-sans-fallback"];
  return [...latin, ...arabic];
}

function loadFaces(): LoadedFace[] {
  if (cache) return cache;
  const loaded: LoadedFace[] = [];
  for (const spec of POSTER_FONT_FACES) {
    const fontPath = path.join(process.cwd(), "assets", "fonts", spec.file);
    if (!existsSync(fontPath)) {
      if (spec.optional) continue;
      throw new Error(`poster_font_missing:${spec.file}`);
    }
    loaded.push({ spec, font: parseFont(readFileSync(fontPath)) });
  }
  cache = loaded;
  return loaded;
}

/**
 * Prefer a real glyph (index > 0) in the requested weight.
 * Chinese must use that weight's Source Han Serif face. Other languages may
 * use the regular face of the same script when no bold file contains the glyph.
 * Nothing may be drawn as .notdef, and Chinese never falls through to another family.
 */
export function shapePosterText(
  text: string,
  fontSize: number,
  weight: PosterWeight,
  trackingEm = 0,
  language: PosterLanguage = "zh",
): ShapedGlyph[] {
  const allowed = new Set(faceIdsForLanguage(language));
  const faces = loadFaces().filter((face) => allowed.has(face.spec.id));
  const tracking = trackingEm * fontSize;
  const chars = Array.from(text);
  const shaped: ShapedGlyph[] = [];
  chars.forEach((ch, index) => {
    if (/\s/u.test(ch)) {
      const latin = faces.find((face) => face.spec.scripts.includes("latn") && face.spec.weight === "regular") ?? faces[0];
      shaped.push({
        ch,
        face: null,
        width: latin.font.getAdvanceWidth(" ", fontSize),
        syntheticBold: false,
      });
      return;
    }
    const candidates = faces.filter((face) => face.font.charToGlyph(ch).index > 0);
    const weighted = candidates.filter((face) => face.spec.weight === weight);
    const chosen = language === "zh" ? weighted[0] : (weighted[0] ?? candidates[0]);
    if (!chosen) throw new Error("caption_glyphs_missing");
    const advance = chosen.font.getAdvanceWidth(ch, fontSize);
    const extra = index < chars.length - 1 ? tracking : 0;
    shaped.push({
      ch,
      face: chosen,
      width: advance + extra,
      syntheticBold: weight === "bold" && chosen.spec.weight !== "bold",
    });
  });
  return shaped;
}

export function measurePosterText(
  text: string,
  fontSize: number,
  weight: PosterWeight,
  trackingEm = 0,
  language: PosterLanguage = "zh",
): number {
  return shapePosterText(text, fontSize, weight, trackingEm, language)
    .reduce((sum, glyph) => sum + glyph.width, 0);
}
