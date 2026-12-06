import type { PosterCopy } from "@/lib/poster/copy";
import type { PosterLanguage } from "@/lib/poster/options";
import { fitStack, px, type LaidRun } from "@/lib/poster/typography";

/**
 * Compact short band from the accepted compact spec.
 * This is the fallback when in-scene type cannot be placed.
 * Band height is the type stack plus padding. There is no 36% floor
 * and the band is not grown toward 45%.
 */

export type BandRatio = "square" | "portrait_34" | "portrait_916" | "landscape_43";

export const MAX_BAND_FRAC: Record<BandRatio, number> = {
  square: 0.18,
  portrait_34: 0.2,
  portrait_916: 0.15,
  landscape_43: 0.27,
};

const COMPACT_TITLE_STEPS: Record<BandRatio, readonly number[]> = {
  square: [56, 48, 44],
  portrait_34: [72, 64, 56, 48, 44],
  landscape_43: [64, 56, 48, 44],
  portrait_916: [64, 56, 48, 44],
};

export function bandRatio(width: number, height: number): BandRatio {
  if (!(height > 0)) return "square";
  const ratio = width / height;
  if (Math.abs(ratio - 1) <= 0.08) return "square";
  if (ratio > 1) return "landscape_43";
  if (ratio <= 0.62) return "portrait_916";
  return "portrait_34";
}

export function compactPads(shortSide: number): { padX: number; padY: number } {
  return {
    padX: Math.round(0.055 * shortSide),
    padY: Math.max(Math.round(0.03 * shortSide), px(28, shortSide)),
  };
}

export interface CompactBandLayout {
  ratio: BandRatio;
  maxBandFrac: number;
  maxBand: number;
  band: number;
  originY: number;
  padX: number;
  padY: number;
  stackHeight: number;
  titleAt1200: number;
  titlePx: number;
  runs: LaidRun[];
  kept: PosterCopy;
}

/** Content-sized bottom band. Null when no complete layer fits under the cap. */
export function layoutCompactBand(
  copy: PosterCopy,
  width: number,
  height: number,
  language: PosterLanguage,
): CompactBandLayout | null {
  const ratio = bandRatio(width, height);
  const shortSide = Math.min(width, height);
  const pads = compactPads(shortSide);
  const maxBandFrac = MAX_BAND_FRAC[ratio];
  const maxBand = Math.round(height * maxBandFrac);
  const maxContent = Math.max(0, maxBand - pads.padY * 2);
  const textWidth = Math.max(px(40, shortSide), width - pads.padX * 2);
  const fitted = fitStack(copy, {
    shortSide,
    maxWidth: textWidth,
    maxHeight: maxContent,
    titleSteps: COMPACT_TITLE_STEPS[ratio],
    language,
  });
  if (!fitted) return null;
  const band = Math.min(maxBand, Math.ceil(fitted.stack.height + pads.padY * 2));
  return {
    ratio,
    maxBandFrac,
    maxBand,
    band,
    originY: height - band,
    padX: pads.padX,
    padY: pads.padY,
    stackHeight: fitted.stack.height,
    titleAt1200: fitted.titleAt1200,
    titlePx: fitted.titlePx,
    runs: fitted.stack.runs,
    kept: fitted.copy,
  };
}
