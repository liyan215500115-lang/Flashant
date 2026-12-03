"use client";

import { useState } from "react";
import { logoPlacement, type LogoCorner, type LogoSizeTier } from "@/lib/logo-overlay";

export function LogoMark({
  logoUrl,
  corner,
  size,
  lightPad,
  frameWidth,
  frameHeight,
}: {
  logoUrl: string;
  corner: LogoCorner;
  size: LogoSizeTier;
  lightPad: boolean;
  frameWidth: number;
  frameHeight: number;
}) {
  const [ratio, setRatio] = useState(3);
  const placement = logoPlacement({
    imageWidth: Math.max(1, frameWidth),
    imageHeight: Math.max(1, frameHeight),
    logoWidth: ratio,
    logoHeight: 1,
    corner,
    size,
    lightPad,
  });
  const box = (part: { left: number; top: number; width: number; height: number }) => ({
    left: `${(part.left / Math.max(1, frameWidth)) * 100}%`,
    top: `${(part.top / Math.max(1, frameHeight)) * 100}%`,
    width: `${(part.width / Math.max(1, frameWidth)) * 100}%`,
    height: `${(part.height / Math.max(1, frameHeight)) * 100}%`,
  });

  return (
    <span className="pd-logo-layer" aria-hidden="true" data-testid="logo-mark">
      {placement.pad && (
        <span
          className="pd-logo-pad"
          data-testid="logo-pad"
          style={{ ...box(placement.pad), borderRadius: placement.pad.radius }}
        />
      )}
      <img
        src={logoUrl}
        alt=""
        className="pd-logo-mark"
        draggable={false}
        style={{ ...box(placement.logo), opacity: placement.opacity, maxWidth: "none", maxHeight: "none" }}
        onLoad={(event) => {
          const img = event.currentTarget;
          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            const next = img.naturalWidth / img.naturalHeight;
            setRatio((current) => (Math.abs(current - next) < 0.01 ? current : next));
          }
        }}
      />
    </span>
  );
}
