import "server-only";
import sharp from "sharp";
import {
  LOGO_OPACITY,
  LOGO_PAD_ALPHA,
  LOGO_PAD_RADIUS,
  logoPlacement,
  type LogoCorner,
  type LogoSizeTier,
} from "@/lib/logo-overlay";

export interface OverlayLogoOptions {
  corner?: LogoCorner;
  size?: LogoSizeTier;
  lightPad?: boolean;
}

/**
 * Composite a logo onto a copy of an image. Returns a new PNG buffer.
 * Callers must not write this buffer back over the stored original.
 * Default: bottom-right, 20% of the short side, 5% margin, fully opaque, no pad.
 */
export async function overlayLogo(
  imageBuffer: Buffer,
  logoBuffer: Buffer,
  options?: OverlayLogoOptions,
): Promise<Buffer> {
  const base = sharp(imageBuffer, { failOn: "none" });
  const imageMeta = await base.metadata();
  const logoMeta = await sharp(logoBuffer, { failOn: "none" }).metadata();
  const imageWidth = imageMeta.width ?? 1;
  const imageHeight = imageMeta.height ?? 1;
  const placement = logoPlacement({
    imageWidth,
    imageHeight,
    logoWidth: logoMeta.width ?? 1,
    logoHeight: logoMeta.height ?? 1,
    corner: options?.corner ?? "br",
    size: options?.size ?? "m",
    lightPad: options?.lightPad ?? false,
  });

  if (placement.opacity !== LOGO_OPACITY) {
    throw new Error("logo overlay opacity must stay fully opaque");
  }

  const logoWidth = Math.max(1, Math.round(placement.logo.width));
  const logoHeight = Math.max(1, Math.round(placement.logo.height));
  const resizedLogo = await sharp(logoBuffer, { failOn: "none" })
    .resize({ width: logoWidth, height: logoHeight, fit: "fill" })
    .ensureAlpha()
    .png()
    .toBuffer();

  const layers: sharp.OverlayOptions[] = [];
  if (placement.pad) {
    const padWidth = Math.max(1, Math.round(placement.pad.width));
    const padHeight = Math.max(1, Math.round(placement.pad.height));
    const radius = Math.min(LOGO_PAD_RADIUS, Math.floor(Math.min(padWidth, padHeight) / 2));
    const svg = Buffer.from(
      `<svg width="${padWidth}" height="${padHeight}" xmlns="http://www.w3.org/2000/svg"><rect x="0" y="0" width="${padWidth}" height="${padHeight}" rx="${radius}" ry="${radius}" fill="#ffffff" fill-opacity="${LOGO_PAD_ALPHA}"/></svg>`,
    );
    layers.push({
      input: svg,
      left: clampOffset(Math.round(placement.pad.left), imageWidth, padWidth),
      top: clampOffset(Math.round(placement.pad.top), imageHeight, padHeight),
    });
  }

  layers.push({
    input: resizedLogo,
    left: clampOffset(Math.round(placement.logo.left), imageWidth, logoWidth),
    top: clampOffset(Math.round(placement.logo.top), imageHeight, logoHeight),
  });

  return sharp(imageBuffer, { failOn: "none" }).composite(layers).png().toBuffer();
}

function clampOffset(offset: number, imageSpan: number, markSpan: number): number {
  const max = Math.max(0, imageSpan - markSpan);
  return Math.min(max, Math.max(0, offset));
}

/**
 * Fetch an image from a URL and return it as a Buffer.
 */
export async function fetchImageBuffer(url: string, timeoutMs = 20_000): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(`Failed to fetch image: ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}
