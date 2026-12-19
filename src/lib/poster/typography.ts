import type { PosterCopy, PosterTag } from "@/lib/poster/copy";
import { measurePosterText, type PosterWeight } from "@/lib/poster/fonts";
import type { PosterLanguage } from "@/lib/poster/options";

/**
 * Word-safe poster type (§3.2.1).
 * Chinese breaks at clause marks or Intl.Segmenter word boundaries.
 * English breaks only at word boundaries.
 * A layer that cannot fit in complete words within its line limit is omitted.
 */

const CLAUSE_SPLIT = /([，。；、！？!?;])/u;
const CONNECTOR_TAIL = /[，、；,;：:\s]+$/u;

export function px(at1200: number, shortSide: number): number {
  return Math.max(1, Math.round((at1200 * shortSide) / 1200));
}

function segmentLocale(language: PosterLanguage): string {
  if (language === "en") return "en";
  if (language === "ja") return "ja";
  if (language === "ko") return "ko";
  return "zh-Hans";
}

/** Clauses keep their ending punctuation so a comma stays with the clause it closes. */
export function splitClauses(text: string): string[] {
  const parts = text.trim().split(CLAUSE_SPLIT).filter((part) => part.length > 0);
  const clauses: string[] = [];
  for (const part of parts) {
    if (clauses.length > 0 && /^[，。；、！？!?;]+$/u.test(part)) {
      clauses[clauses.length - 1] += part;
    } else if (!/^[，。；、！？!?;]+$/u.test(part)) {
      clauses.push(part);
    }
  }
  return clauses.map((clause) => clause.trim()).filter(Boolean);
}

function measure(
  text: string,
  fontSize: number,
  weight: PosterWeight,
  trackingEm: number,
  language: PosterLanguage,
): number {
  if (!text) return 0;
  return measurePosterText(text, fontSize, weight, trackingEm, language);
}

function wrapTokens(
  text: string,
  maxWidth: number,
  fontSize: number,
  weight: PosterWeight,
  trackingEm: number,
  maxLines: number,
  language: PosterLanguage,
): string[] | null {
  const locale = segmentLocale(language);
  const tokens: string[] = [];
  let pendingSpace = false;
  for (const part of new Intl.Segmenter(locale, { granularity: "word" }).segment(text.trim())) {
    if (!part.segment) continue;
    if (/^\s+$/u.test(part.segment)) {
      if (tokens.length > 0) pendingSpace = true;
      continue;
    }
    tokens.push(pendingSpace ? ` ${part.segment}` : part.segment);
    pendingSpace = false;
  }
  if (tokens.length === 0) return [];
  const lines: string[] = [];
  let current = "";
  for (const token of tokens) {
    const next = current ? current + token : token.trimStart();
    if (measure(next, fontSize, weight, trackingEm, language) <= maxWidth + 0.5) {
      current = next;
      continue;
    }
    if (!current.trim()) return null;
    lines.push(current.trimEnd());
    if (lines.length >= maxLines) return null;
    const word = token.trim();
    if (measure(word, fontSize, weight, trackingEm, language) > maxWidth + 0.5) return null;
    current = word;
  }
  if (current) {
    if (lines.length >= maxLines) return null;
    lines.push(current);
  }
  return lines;
}

/**
 * Wrap the whole string into at most `maxLines` without splitting a word.
 * Clauses stay intact when they fit on a line. Returns null if the whole
 * string does not fit.
 */
export function wrapWhole(
  text: string,
  maxWidth: number,
  fontSize: number,
  weight: PosterWeight,
  trackingEm: number,
  maxLines: number,
  language: PosterLanguage,
): string[] | null {
  const source = text.trim();
  if (!source) return [];
  if (!(maxWidth > 0) || maxLines < 1) return null;
  const clauses = splitClauses(source);
  if (clauses.length === 0) return [];
  const lines: string[] = [];
  let index = 0;
  while (index < clauses.length) {
    if (lines.length >= maxLines) return null;
    let packed = "";
    let next = index;
    while (next < clauses.length) {
      const candidate = packed + clauses[next];
      if (measure(candidate, fontSize, weight, trackingEm, language) <= maxWidth + 0.5) {
        packed = candidate;
        next += 1;
        continue;
      }
      break;
    }
    if (next > index) {
      lines.push(packed);
      index = next;
      continue;
    }
    const budget = maxLines - lines.length;
    const wrapped = wrapTokens(clauses[index], maxWidth, fontSize, weight, trackingEm, budget, language);
    if (!wrapped || wrapped.length === 0) return null;
    lines.push(...wrapped);
    index += 1;
    if (lines.length > maxLines) return null;
  }
  return lines;
}

function stripConnector(clausePrefix: string): string {
  return clausePrefix.replace(CONNECTOR_TAIL, "").trim();
}

/**
 * Full text if it fits. Otherwise the longest leading run of complete clauses
 * that fits. Null means the layer must be dropped — never a mid-word fragment.
 */
export function shortenToComplete(
  text: string,
  maxWidth: number,
  fontSize: number,
  weight: PosterWeight,
  trackingEm: number,
  maxLines: number,
  language: PosterLanguage,
): string | null {
  const source = text.trim();
  if (!source) return null;
  if (wrapWhole(source, maxWidth, fontSize, weight, trackingEm, maxLines, language)) return source;
  const clauses = splitClauses(source);
  for (let count = clauses.length - 1; count >= 1; count -= 1) {
    const candidate = stripConnector(clauses.slice(0, count).join(""));
    if (!candidate) continue;
    if (wrapWhole(candidate, maxWidth, fontSize, weight, trackingEm, maxLines, language)) return candidate;
  }
  return null;
}

/** Serif title ladder from the type spec. In-scene and the compact band share it. */
export const SERIF_TITLE_STEPS = {
  square: [68, 60, 52, 44],
  portrait_34: [76, 68, 60, 52, 44],
  landscape_43: [60, 52, 44],
  portrait_916: [60, 52, 44],
} as const;

export type PosterRole = "series" | "title" | "dek" | "tagEn" | "tagCn";

export interface LaidRun {
  role: PosterRole;
  text: string;
  fontSize: number;
  weight: PosterWeight;
  trackingEm: number;
  contrastMin: number;
  /** Em-box top, relative to the stack origin. */
  top: number;
  /** Horizontal offset from the stack origin. Used by the three bottom points. */
  dx?: number;
}

export interface LaidStack {
  runs: LaidRun[];
  height: number;
}

export interface StackLimits {
  shortSide: number;
  maxWidth: number;
  maxHeight: number;
  titleSteps: readonly number[];
  language: PosterLanguage;
}

function pushRun(
  runs: LaidRun[],
  cursor: number,
  role: PosterRole,
  text: string,
  fontSize: number,
  weight: PosterWeight,
  trackingEm: number,
  contrastMin: number,
): number {
  runs.push({ role, text, fontSize, weight, trackingEm, contrastMin, top: cursor });
  return cursor + fontSize;
}

/** Place a copy that already fits. Empty layers add neither a line nor a gap. */
export function layStack(
  copy: PosterCopy,
  titleSize: number,
  shortSide: number,
  maxWidth: number,
  language: PosterLanguage,
  titleMaxLines = 2,
): LaidStack {
  const seriesSize = px(20, shortSide);
  const dekSize = px(24, shortSide);
  const tagEnSize = px(16, shortSide);
  const tagCnSize = px(15, shortSide);
  const gapSeriesTitle = px(12, shortSide);
  const gapTitleDek = px(12, shortSide);
  const gapDekTags = px(14, shortSide);
  const gapTagGroup = px(24, shortSide);
  const cnGap = px(5, shortSide);
  const titleLead = Math.max(1, Math.round(titleSize * 0.12));
  const dekLead = Math.max(1, Math.round(dekSize * 0.4));

  const series = copy.series
    ? wrapWhole(copy.series, maxWidth, seriesSize, "regular", 0.04, 1, language)?.[0] ?? ""
    : "";
  const titleLines = copy.title
    ? wrapWhole(copy.title, maxWidth, titleSize, "bold", 0, titleMaxLines, language) ?? []
    : [];
  const dekLines = copy.dek
    ? wrapWhole(copy.dek, maxWidth, dekSize, "regular", 0, 2, language) ?? []
    : [];
  const tags: PosterTag[] = [];
  for (const tag of copy.tags.slice(0, 3)) {
    const en = wrapWhole(tag.en, maxWidth, tagEnSize, "regular", 0.04, 1, language)?.[0] ?? "";
    if (!en) continue;
    const cn = tag.cn
      ? wrapWhole(tag.cn, maxWidth, tagCnSize, "regular", 0, 1, language)?.[0] ?? ""
      : "";
    tags.push({ en, cn });
  }

  const runs: LaidRun[] = [];
  let cursor = 0;
  let lastSize = 0;
  if (series) {
    cursor = pushRun(runs, cursor, "series", series, seriesSize, "regular", 0.04, 3.5);
    lastSize = seriesSize;
    if (titleLines.length > 0 || dekLines.length > 0 || tags.length > 0) cursor += gapSeriesTitle;
  }
  if (titleLines.length > 0) {
    titleLines.forEach((line, index) => {
      cursor = pushRun(runs, cursor, "title", line, titleSize, "bold", 0, 4.5);
      if (index < titleLines.length - 1) cursor += titleLead;
    });
    lastSize = titleSize;
    if (dekLines.length > 0 || tags.length > 0) cursor += gapTitleDek;
  }
  if (dekLines.length > 0) {
    dekLines.forEach((line, index) => {
      cursor = pushRun(runs, cursor, "dek", line, dekSize, "regular", 0, 3.5);
      if (index < dekLines.length - 1) cursor += dekLead;
    });
    lastSize = dekSize;
    if (tags.length > 0) cursor += gapDekTags;
  }
  tags.forEach((tag, index) => {
    cursor = pushRun(runs, cursor, "tagEn", tag.en, tagEnSize, "regular", 0.04, 3.5);
    lastSize = tagEnSize;
    if (tag.cn) {
      cursor += cnGap;
      cursor = pushRun(runs, cursor, "tagCn", tag.cn, tagCnSize, "regular", 0, 3.5);
      lastSize = tagCnSize;
    }
    if (index < tags.length - 1) cursor += gapTagGroup;
  });
  if (runs.length === 0) return { runs, height: 0 };
  return { runs, height: cursor + Math.round(lastSize * 0.2) };
}

function cloneCopy(copy: PosterCopy): PosterCopy {
  return {
    series: copy.series.trim(),
    title: copy.title.trim(),
    dek: copy.dek.trim(),
    tags: copy.tags.slice(0, 3).map((tag) => ({ en: tag.en.trim(), cn: tag.cn.trim() })),
  };
}

function dropTagCn(copy: PosterCopy): PosterCopy | null {
  for (let index = copy.tags.length - 1; index >= 0; index -= 1) {
    if (copy.tags[index].cn) {
      const tags = copy.tags.slice();
      tags[index] = { en: tags[index].en, cn: "" };
      return { ...copy, tags };
    }
  }
  return null;
}

function widthFitFixedLayers(copy: PosterCopy, maxWidth: number, shortSide: number, language: PosterLanguage): PosterCopy {
  const seriesSize = px(20, shortSide);
  const dekSize = px(24, shortSide);
  const tagEnSize = px(16, shortSide);
  const tagCnSize = px(15, shortSide);
  const series = copy.series
    ? shortenToComplete(copy.series, maxWidth, seriesSize, "regular", 0.04, 1, language) ?? ""
    : "";
  const dek = copy.dek
    ? shortenToComplete(copy.dek, maxWidth, dekSize, "regular", 0, 2, language) ?? ""
    : "";
  const tags: PosterTag[] = [];
  for (const tag of copy.tags) {
    const en = shortenToComplete(tag.en, maxWidth, tagEnSize, "regular", 0.04, 1, language);
    if (!en) continue;
    const cn = tag.cn ? shortenToComplete(tag.cn, maxWidth, tagCnSize, "regular", 0, 1, language) ?? "" : "";
    tags.push({ en, cn });
  }
  return { series, title: copy.title, dek, tags };
}

function fits(
  copy: PosterCopy,
  titlePx: number,
  limits: StackLimits,
  titleMaxLines: number,
): LaidStack | null {
  if (copy.title && !wrapWhole(copy.title, limits.maxWidth, titlePx, "bold", 0, titleMaxLines, limits.language)) {
    return null;
  }
  const laid = layStack(copy, titlePx, limits.shortSide, limits.maxWidth, limits.language, titleMaxLines);
  if (laid.runs.length === 0) return null;
  if (laid.height > limits.maxHeight + 0.5) return null;
  return laid;
}

export interface FittedStack {
  copy: PosterCopy;
  titleAt1200: number;
  titlePx: number;
  stack: LaidStack;
}

/**
 * Title ladder, then drop whole layers. Never cuts a word to buy a fit.
 * Title size stays at the last ladder step once layers start dropping.
 */
export function fitStack(copy: PosterCopy, limits: StackLimits): FittedStack | null {
  if (limits.titleSteps.length === 0 || !(limits.maxHeight > 0)) return null;
  let working = widthFitFixedLayers(cloneCopy(copy), limits.maxWidth, limits.shortSide, limits.language);
  for (const titleAt1200 of limits.titleSteps) {
    const titlePx = px(titleAt1200, limits.shortSide);
    const stack = fits(working, titlePx, limits, 2);
    if (stack) return { copy: working, titleAt1200, titlePx, stack };
  }
  const titleAt1200 = limits.titleSteps[limits.titleSteps.length - 1];
  const titlePx = px(titleAt1200, limits.shortSide);
  if (working.title && !wrapWhole(working.title, limits.maxWidth, titlePx, "bold", 0, 2, limits.language)) {
    working = {
      ...working,
      title: shortenToComplete(working.title, limits.maxWidth, titlePx, "bold", 0, 2, limits.language) ?? "",
    };
  }
  const accept = (next: PosterCopy): FittedStack | null => {
    const stack = fits(next, titlePx, limits, 2);
    return stack ? { copy: next, titleAt1200, titlePx, stack } : null;
  };
  let fitted = accept(working);
  if (fitted) return fitted;
  while (working.tags.length > 0) {
    const withoutCn = dropTagCn(working);
    working = withoutCn ?? { ...working, tags: working.tags.slice(0, -1) };
    fitted = accept(working);
    if (fitted) return fitted;
    if (!withoutCn && working.tags.length === 0) break;
  }
  if (working.title) {
    const oneLine = shortenToComplete(working.title, limits.maxWidth, titlePx, "bold", 0, 1, limits.language) ?? "";
    working = { ...working, title: oneLine };
    fitted = accept(working);
    if (fitted) return fitted;
  }
  if (working.dek) {
    working = { ...working, dek: "" };
    fitted = accept(working);
    if (fitted) return fitted;
  }
  const seriesOnly: PosterCopy = { series: working.series, title: "", dek: "", tags: [] };
  const titleOnly: PosterCopy = { series: "", title: working.title, dek: "", tags: [] };
  const titleFit = titleOnly.title ? accept(titleOnly) : null;
  const seriesFit = seriesOnly.series ? accept(seriesOnly) : null;
  if (titleFit) return titleFit;
  if (seriesFit) return seriesFit;
  return null;
}

function lineFits(
  text: string,
  maxWidth: number,
  fontSize: number,
  weight: PosterWeight,
  trackingEm: number,
  maxLines: number,
  language: PosterLanguage,
): string[] | null {
  const wrapped = wrapWhole(text, maxWidth, fontSize, weight, trackingEm, maxLines, language);
  if (!wrapped) return null;
  const painted = wrapped.join("").replace(/\s+/g, "");
  const source = text.replace(/\s+/g, "");
  if (painted !== source) return null;
  return wrapped;
}

/** Two title lines stay separate. A single filled title is split without dropping characters. */
function splitTitleParts(title: string): string[] {
  const parts = title.split(/\n/).map((line) => line.trim()).filter(Boolean);
  if (parts.length !== 1) return parts;
  const line = parts[0];
  const chars = Array.from(line);
  if (chars.length < 4) return parts;
  const mid = Math.ceil(line.length / 2);
  const space = line.lastIndexOf(" ", mid + 2);
  if (space > 0 && space < line.length - 1) {
    return [line.slice(0, space).trim(), line.slice(space + 1).trim()].filter(Boolean);
  }
  const cut = Math.ceil(chars.length / 2);
  return [chars.slice(0, cut).join(""), chars.slice(cut).join("")];
}

/**
 * Every layer the merchant or the writer supplied, at a size that fits.
 * Lines are never shortened and points are never dropped. A newline in the
 * title is a hard break between the two title lines. Series names are not drawn.
 * The three selling points sit in one horizontal row.
 */
export function layoutCompleteStack(
  copy: PosterCopy,
  maxWidth: number,
  maxHeight: number,
  shortSide: number,
  language: PosterLanguage,
): LaidStack | null {
  if (!(maxWidth > 8) || !(maxHeight > 8)) return null;
  const titleParts = splitTitleParts(copy.title);
  const scales = [1, 0.92, 0.84, 0.76, 0.68, 0.6, 0.54, 0.48, 0.42, 0.36, 0.3, 0.26];
  // Keep each title line intact before allowing a wrap.
  for (const titleLines of [1, 2]) {
  for (const scale of scales) {
    const titleSize = Math.max(12, Math.round(px(40, shortSide) * scale));
    const dekSize = Math.max(10, Math.round(px(22, shortSide) * scale));
    const readablePoints = shortSide >= 640;
    const pointScale = readablePoints ? Math.max(scale, 0.84) : scale;
    const mainSize = Math.max(readablePoints ? 22 : 9, Math.round(px(readablePoints ? 28 : 18, shortSide) * pointScale));
    const subSize = Math.max(readablePoints ? 16 : 8, Math.round(px(readablePoints ? 22 : 15, shortSide) * pointScale));
    const gap = Math.max(4, Math.round(px(10, shortSide) * scale));
    const colGap = Math.max(6, Math.round(px(14, shortSide) * scale));
    const titles: string[][] = [];
    let titlesOk = true;
    for (const part of titleParts) {
      const lines = lineFits(part, maxWidth, titleSize, "bold", 0, titleLines, language);
      if (!lines) {
        titlesOk = false;
        break;
      }
      titles.push(lines);
    }
    if (!titlesOk) continue;
    const dek = copy.dek
      ? lineFits(copy.dek, maxWidth, dekSize, "regular", 0, 3, language)
      : [];
    if (!dek) continue;
    const points = copy.tags.slice(0, 3).filter((tag) => tag.en || tag.cn);
    const colW = points.length > 0
      ? Math.floor((maxWidth - colGap * Math.max(0, points.length - 1)) / points.length)
      : maxWidth;
    if (points.length > 0 && colW < 16) continue;
    const tags: Array<{ en: string[]; cn: string[] }> = [];
    let tagsOk = true;
    for (const tag of points) {
      const en = tag.en ? lineFits(tag.en, colW, mainSize, "regular", 0.04, 3, language) : [];
      const cn = tag.cn ? lineFits(tag.cn, colW, subSize, "regular", 0, 3, language) : [];
      if (!en || !cn) {
        tagsOk = false;
        break;
      }
      tags.push({ en, cn });
    }
    if (!tagsOk) continue;
    const runs: LaidRun[] = [];
    let cursor = 0;
    let lastSize = 0;
    const pushLines = (
      lines: string[],
      role: PosterRole,
      size: number,
      weight: PosterWeight,
      tracking: number,
      contrast: number,
      lead: number,
    ) => {
      lines.forEach((line, index) => {
        cursor = pushRun(runs, cursor, role, line, size, weight, tracking, contrast);
        if (index < lines.length - 1) cursor += lead;
      });
      lastSize = size;
    };
    if (titles.length) {
      titles.forEach((lines, index) => {
        pushLines(lines, "title", titleSize, "bold", 0, 4.5, Math.max(2, Math.round(titleSize * 0.12)));
        if (index < titles.length - 1) cursor += Math.max(2, Math.round(titleSize * 0.16));
      });
      cursor += gap;
    }
    if (dek.length) {
      pushLines(dek, "dek", dekSize, "regular", 0, 3.5, Math.max(2, Math.round(dekSize * 0.2)));
      cursor += gap;
    }
    if (tags.length > 0) {
      const rowTop = cursor;
      let rowBottom = rowTop;
      tags.forEach((tag, index) => {
        const dx = index * (colW + colGap);
        let local = rowTop;
        const pushCol = (lines: string[], role: PosterRole, size: number, weight: PosterWeight, tracking: number, contrast: number) => {
          lines.forEach((line, lineIndex) => {
            runs.push({ role, text: line, fontSize: size, weight, trackingEm: tracking, contrastMin: contrast, top: local, dx });
            local += size;
            if (lineIndex < lines.length - 1) local += 2;
          });
          lastSize = size;
        };
        if (tag.en.length) pushCol(tag.en, "tagEn", mainSize, "regular", 0.04, 3.5);
        if (tag.cn.length) {
          local += Math.max(2, Math.round(subSize * 0.2));
          pushCol(tag.cn, "tagCn", subSize, "regular", 0, 3.5);
        }
        rowBottom = Math.max(rowBottom, local);
      });
      cursor = rowBottom;
    }
    if (runs.length === 0) continue;
    const height = cursor + Math.round(lastSize * 0.15);
    if (height <= maxHeight + 0.5) return { runs, height };
  }
  }
  return null;
}
