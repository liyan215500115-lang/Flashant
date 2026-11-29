import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  LOGO_MARGIN_FRACTION,
  LOGO_OPACITY,
  LOGO_PAD_ALPHA,
  LOGO_PAD_PADDING_FRACTION,
  LOGO_PAD_RADIUS,
  LOGO_SIZE_FRACTION,
  brandStylePromptSuffix,
  canUseLogoOverlay,
  initialExportChoice,
  logoPlacement,
  parseProjectReturn,
  settingsLogoHref,
} from "@/lib/logo-overlay";
import { overlayLogo } from "@/lib/overlay-logo";

describe("logo overlay geometry", () => {
  const image = { imageWidth: 1000, imageHeight: 800, logoWidth: 300, logoHeight: 100 };

  it("sizes the logo from the short side and parks it bottom-right by default", () => {
    const placed = logoPlacement({ ...image, corner: "br", size: "m", lightPad: false });
    expect(placed.shortSide).toBe(800);
    expect(placed.opacity).toBe(LOGO_OPACITY);
    expect(placed.opacity).toBe(1);
    expect(placed.margin).toBe(800 * LOGO_MARGIN_FRACTION);
    expect(placed.logo.width).toBeCloseTo(800 * LOGO_SIZE_FRACTION.m);
    expect(placed.logo.height).toBeCloseTo(placed.logo.width * (100 / 300));
    expect(placed.logo.left).toBeCloseTo(1000 - placed.margin - placed.logo.width);
    expect(placed.logo.top).toBeCloseTo(800 - placed.margin - placed.logo.height);
    expect(placed.pad).toBeNull();
  });

  it("uses the same short-side margin for every corner and the three size tiers", () => {
    for (const size of ["s", "m", "l"] as const) {
      const placed = logoPlacement({ ...image, corner: "tl", size, lightPad: false });
      expect(placed.logo.width).toBeCloseTo(800 * LOGO_SIZE_FRACTION[size]);
      expect(placed.logo.left).toBeCloseTo(800 * 0.05);
      expect(placed.logo.top).toBeCloseTo(800 * 0.05);
    }
    const right = logoPlacement({ ...image, corner: "tr", size: "l", lightPad: false });
    expect(right.logo.left).toBeCloseTo(1000 - right.margin - right.logo.width);
    expect(right.logo.top).toBeCloseTo(right.margin);
    const bottom = logoPlacement({ ...image, corner: "bl", size: "s", lightPad: false });
    expect(bottom.logo.left).toBeCloseTo(bottom.margin);
    expect(bottom.logo.top).toBeCloseTo(800 - bottom.margin - bottom.logo.height);
  });

  it("draws a tight white pad outside the logo without moving the outer edge inside the margin", () => {
    const placed = logoPlacement({ ...image, corner: "br", size: "m", lightPad: true });
    const logoShort = Math.min(placed.logo.width, placed.logo.height);
    expect(placed.pad).not.toBeNull();
    const pad = placed.pad!;
    expect(pad.radius).toBe(LOGO_PAD_RADIUS);
    expect(pad.color).toBe(`rgba(255,255,255,${LOGO_PAD_ALPHA})`);
    expect(pad.width - placed.logo.width).toBeCloseTo(logoShort * LOGO_PAD_PADDING_FRACTION * 2);
    expect(pad.left).toBeCloseTo(1000 - placed.margin - pad.width);
    expect(pad.top).toBeCloseTo(800 - placed.margin - pad.height);
    expect(placed.logo.left).toBeGreaterThan(pad.left);
    expect(placed.logo.top).toBeGreaterThan(pad.top);
  });

  it("composites an opaque logo into the chosen corner and leaves the opposite corner clean", async () => {
    const base = await sharp({
      create: { width: 100, height: 80, channels: 3, background: { r: 200, g: 20, b: 20 } },
    }).png().toBuffer();
    const logo = await sharp({
      create: { width: 20, height: 10, channels: 4, background: { r: 0, g: 0, b: 255, alpha: 1 } },
    }).png().toBuffer();

    const png = await overlayLogo(base, logo, { corner: "br", size: "m", lightPad: false });
    const placed = logoPlacement({
      imageWidth: 100,
      imageHeight: 80,
      logoWidth: 20,
      logoHeight: 10,
      corner: "br",
      size: "m",
      lightPad: false,
    });
    const x = Math.round(placed.logo.left + placed.logo.width / 2);
    const y = Math.round(placed.logo.top + placed.logo.height / 2);
    const { data } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
    const at = (px: number, py: number) => [data[(py * 100 + px) * 4], data[(py * 100 + px) * 4 + 2]];
    expect(at(x, y)).toEqual([0, 255]);
    expect(at(0, 0)).toEqual([200, 20]);
  });

  it("does not put the logo file into the generation prompt and ignores plan tier", () => {
    const suffix = brandStylePromptSuffix({
      name: "雾桐",
      colors: ["#112233", "#abcdef"],
    });
    expect(suffix).toContain("雾桐");
    expect(suffix).toContain("#112233");
    expect(suffix).not.toContain("https://cdn.example/brand-logo.png");
    expect(suffix).not.toContain("logoUrl");
    expect(canUseLogoOverlay(true, "FREE")).toBe(true);
    expect(canUseLogoOverlay(true, "PRO")).toBe(true);
    expect(canUseLogoOverlay(false, "BUSINESS")).toBe(false);
    expect(initialExportChoice("download", null)).toBe("clean");
    expect(initialExportChoice("publish", null)).toBe("clean");
    expect(initialExportChoice("publish", "logo")).toBe("logo");
    expect(initialExportChoice("download", "both")).toBe("both");
  });

  it("builds a settings return that comes back to the project panel", () => {
    expect(settingsLogoHref("proj_lotion")).toBe("/settings?return=%2Fprojects%2Fproj_lotion#brand-presets");
    expect(parseProjectReturn("/projects/proj_lotion")).toEqual({
      projectId: "proj_lotion",
      href: "/projects/proj_lotion?overlay=open",
    });
    expect(parseProjectReturn("https://evil.example/projects/proj_lotion")).toBeNull();
    expect(parseProjectReturn("//evil.example")).toBeNull();
  });
});
