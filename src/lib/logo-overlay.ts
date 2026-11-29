/**
 * Project-page logo overlay. Geometry only — this module does not draw pixels
 * and must not be used to replace a stored original.
 *
 * Size is the logo width as a fraction of the image short side. The mark sits
 * in one corner, inset by 5% of that short side. Opacity is always opaque.
 */

export const LOGO_CORNERS = ["tl", "tr", "bl", "br"] as const;
export type LogoCorner = (typeof LOGO_CORNERS)[number];

export const LOGO_SIZES = ["s", "m", "l"] as const;
export type LogoSizeTier = (typeof LOGO_SIZES)[number];

export const LOGO_EXPORT_CHOICES = ["clean", "logo", "both"] as const;
export type LogoExportChoice = (typeof LOGO_EXPORT_CHOICES)[number];

export const LOGO_SIZE_FRACTION: Record<LogoSizeTier, number> = {
  s: 0.14,
  m: 0.2,
  l: 0.26,
};

export const LOGO_MARGIN_FRACTION = 0.05;
export const LOGO_OPACITY = 1;
/** Padding around the logo, as a fraction of the logo's own short side. */
export const LOGO_PAD_PADDING_FRACTION = 0.18;
export const LOGO_PAD_RADIUS = 4;
export const LOGO_PAD_ALPHA = 0.88;
export const LOGO_PAD_COLOR = `rgba(255,255,255,${LOGO_PAD_ALPHA})`;

export interface LogoOverlaySettings {
  brandPresetId: string | null;
  corner: LogoCorner;
  size: LogoSizeTier;
  lightPad: boolean;
  /** Null means "all successful finished shots, not originals". */
  imageIds: string[] | null;
  lastExportChoice: LogoExportChoice | null;
}

export interface LogoBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface LogoPlacement {
  opacity: number;
  margin: number;
  shortSide: number;
  logo: LogoBox;
  pad: (LogoBox & { radius: number; color: string }) | null;
}

export type LogoPanelMode =
  | "no-logo-shots"
  | "no-logo-empty"
  | "logo-shots"
  | "logo-originals"
  | "logo-empty";

const PROJECT_RETURN = /^\/projects\/([A-Za-z0-9_-]+)\/?$/;

export function defaultLogoOverlay(brandPresetId: string | null = null): LogoOverlaySettings {
  return {
    brandPresetId,
    corner: "br",
    size: "m",
    lightPad: false,
    imageIds: null,
    lastExportChoice: null,
  };
}

function isCorner(value: unknown): value is LogoCorner {
  return typeof value === "string" && (LOGO_CORNERS as readonly string[]).includes(value);
}

function isSize(value: unknown): value is LogoSizeTier {
  return typeof value === "string" && (LOGO_SIZES as readonly string[]).includes(value);
}

function isChoice(value: unknown): value is LogoExportChoice {
  return typeof value === "string" && (LOGO_EXPORT_CHOICES as readonly string[]).includes(value);
}

export function parseLogoOverlay(value: unknown, fallbackBrandId: string | null = null): LogoOverlaySettings {
  const base = defaultLogoOverlay(fallbackBrandId);
  if (!value || typeof value !== "object" || Array.isArray(value)) return base;
  const raw = value as Record<string, unknown>;
  const brandPresetId = typeof raw.brandPresetId === "string" && raw.brandPresetId
    ? raw.brandPresetId
    : fallbackBrandId;
  const imageIds = Array.isArray(raw.imageIds)
    ? raw.imageIds.filter((id): id is string => typeof id === "string" && id.length > 0)
    : null;
  return {
    brandPresetId,
    corner: isCorner(raw.corner) ? raw.corner : base.corner,
    size: isSize(raw.size) ? raw.size : base.size,
    lightPad: raw.lightPad === true,
    imageIds,
    lastExportChoice: isChoice(raw.lastExportChoice) ? raw.lastExportChoice : null,
  };
}

/**
 * Any account that already uploaded a logo may overlay it.
 * Plan tier is ignored on purpose: v1 has no FREE paywall for this step.
 */
export function canUseLogoOverlay(hasUploadedLogo: boolean, planTier?: string | null): boolean {
  void planTier;
  return hasUploadedLogo;
}

export function logoPanelMode(input: {
  hasLogo: boolean;
  generatedCount: number;
  originalCount: number;
}): LogoPanelMode {
  if (!input.hasLogo) return input.generatedCount > 0 ? "no-logo-shots" : "no-logo-empty";
  if (input.generatedCount > 0) return "logo-shots";
  if (input.originalCount > 0) return "logo-originals";
  return "logo-empty";
}

export function activeBrandLogo<T extends { id: string; logoUrl: string | null }>(
  presets: readonly T[],
  preferredId: string | null,
): T | null {
  const withLogo = presets.filter((preset) => Boolean(preset.logoUrl));
  if (withLogo.length === 0) return null;
  return withLogo.find((preset) => preset.id === preferredId) ?? withLogo[0];
}

export function initialExportChoice(
  kind: "download" | "publish",
  last: LogoExportChoice | null,
): LogoExportChoice {
  if (!last) return "clean";
  if (kind === "publish") return last === "clean" ? "clean" : "logo";
  return last;
}

export function overlayAppliesToImage(input: {
  imageId: string;
  kind: "original" | "generated";
  settings: LogoOverlaySettings;
  succeededIds: readonly string[];
}): boolean {
  const { imageId, kind, settings, succeededIds } = input;
  if (settings.imageIds == null) return kind === "generated";
  if (settings.imageIds.includes(imageId)) return true;
  const mentionsFinished = settings.imageIds.some((id) => succeededIds.includes(id));
  return kind === "generated" && !mentionsFinished;
}

export function initialApplyIds(input: {
  settings: LogoOverlaySettings;
  succeededIds: readonly string[];
  originalIds: readonly string[];
  presetFromSelection?: readonly string[] | null;
}): string[] {
  const known = new Set([...input.succeededIds, ...input.originalIds]);
  const keep = (ids: readonly string[]) => ids.filter((id) => known.has(id));
  if (input.presetFromSelection && input.presetFromSelection.length > 0) {
    const selected = keep(input.presetFromSelection);
    if (selected.length > 0) return selected;
  }
  if (input.settings.imageIds == null) {
    return input.succeededIds.length > 0 ? [...input.succeededIds] : [...input.originalIds];
  }
  const explicit = keep(input.settings.imageIds);
  const mentionsFinished = explicit.some((id) => input.succeededIds.includes(id));
  if (!mentionsFinished) {
    const originals = explicit.filter((id) => input.originalIds.includes(id));
    return [...input.succeededIds, ...originals];
  }
  return explicit;
}

export function settingsLogoHref(projectId: string): string {
  return `/settings?return=${encodeURIComponent(`/projects/${projectId}`)}#brand-presets`;
}

export function parseProjectReturn(value: string | null | undefined): { projectId: string; href: string } | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.includes("\\") || trimmed.includes("@")) {
    return null;
  }
  const path = trimmed.split(/[?#]/)[0];
  const match = PROJECT_RETURN.exec(path);
  if (!match) return null;
  return { projectId: match[1], href: `/projects/${match[1]}?overlay=open` };
}

export function logoPlacement(input: {
  imageWidth: number;
  imageHeight: number;
  logoWidth: number;
  logoHeight: number;
  corner: LogoCorner;
  size: LogoSizeTier;
  lightPad: boolean;
}): LogoPlacement {
  const imageWidth = Math.max(1, input.imageWidth);
  const imageHeight = Math.max(1, input.imageHeight);
  const shortSide = Math.min(imageWidth, imageHeight);
  const aspect = input.logoWidth > 0 && input.logoHeight > 0 ? input.logoHeight / input.logoWidth : 1;
  const width = shortSide * LOGO_SIZE_FRACTION[input.size];
  const height = width * aspect;
  const margin = shortSide * LOGO_MARGIN_FRACTION;
  const logoShort = Math.min(width, height);
  const padInset = input.lightPad ? logoShort * LOGO_PAD_PADDING_FRACTION : 0;
  const outerWidth = width + padInset * 2;
  const outerHeight = height + padInset * 2;

  let outerLeft = margin;
  let outerTop = margin;
  if (input.corner === "tr" || input.corner === "br") outerLeft = imageWidth - margin - outerWidth;
  if (input.corner === "bl" || input.corner === "br") outerTop = imageHeight - margin - outerHeight;

  const pad = input.lightPad
    ? {
        left: outerLeft,
        top: outerTop,
        width: outerWidth,
        height: outerHeight,
        radius: LOGO_PAD_RADIUS,
        color: LOGO_PAD_COLOR,
      }
    : null;

  return {
    opacity: LOGO_OPACITY,
    margin,
    shortSide,
    logo: {
      left: outerLeft + padInset,
      top: outerTop + padInset,
      width,
      height,
    },
    pad,
  };
}

/**
 * Brand preset style and colors may stay in the generation prompt.
 * The logo file itself is never injected — overlay happens later, on export.
 */
export function brandStylePromptSuffix(preset: { name: string; colors?: unknown }): string {
  const colors = Array.isArray(preset.colors)
    ? preset.colors.filter((color): color is string => typeof color === "string").slice(0, 3)
    : [];
  const colorHint = colors.length > 0 ? `, brand colors: ${colors.join(", ")}` : "";
  return `, brand identity: "${preset.name}"${colorHint}, consistent with brand visual style, professional product photography`;
}
