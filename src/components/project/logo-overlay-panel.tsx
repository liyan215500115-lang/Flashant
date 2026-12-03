"use client";

import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import { useT } from "@/components/i18n-provider";
import { AiEditLink } from "@/components/project/ai-edit-link";
import { LogoMark } from "@/components/project/logo-mark";
import {
  LOGO_CORNERS,
  LOGO_SIZES,
  settingsLogoHref,
  type LogoCorner,
  type LogoOverlaySettings,
  type LogoPanelMode,
  type LogoSizeTier,
} from "@/lib/logo-overlay";

export interface LogoPanelShot {
  id: string;
  kind: "original" | "generated";
  src: string | null;
  alt: string;
}

export interface LogoPanelPreset {
  id: string;
  logoUrl: string;
}

const CORNER_KEY: Record<LogoCorner, string> = {
  tl: "detail.logoCornerTl",
  tr: "detail.logoCornerTr",
  bl: "detail.logoCornerBl",
  br: "detail.logoCornerBr",
};

const SIZE_KEY: Record<LogoSizeTier, string> = {
  s: "detail.logoSizeS",
  m: "detail.logoSizeM",
  l: "detail.logoSizeL",
};

export function LogoOverlayPanel({
  mode,
  projectId,
  shots,
  presets,
  initial,
  initialChecked,
  saving,
  onClose,
  onSave,
}: {
  mode: LogoPanelMode;
  projectId: string;
  shots: LogoPanelShot[];
  presets: LogoPanelPreset[];
  initial: LogoOverlaySettings;
  initialChecked: string[];
  saving: boolean;
  onClose: () => void;
  onSave: (next: LogoOverlaySettings) => void;
}) {
  const { t } = useT();
  const [corner, setCorner] = useState<LogoCorner>(initial.corner);
  const [size, setSize] = useState<LogoSizeTier>(initial.size);
  const [lightPad, setLightPad] = useState(initial.lightPad);
  const [brandPresetId, setBrandPresetId] = useState<string | null>(initial.brandPresetId ?? presets[0]?.id ?? null);
  const [checked, setChecked] = useState<string[]>(initialChecked);
  const [frame, setFrame] = useState({ width: 1000, height: 1000 });

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const logoUrl = presets.find((preset) => preset.id === brandPresetId)?.logoUrl ?? presets[0]?.logoUrl ?? null;
  const settingsHref = settingsLogoHref(projectId);
  const guide = mode === "no-logo-shots" || mode === "no-logo-empty";
  const previewShot = (mode === "logo-shots"
    ? shots.find((shot) => shot.kind === "generated" && checked.includes(shot.id) && shot.src)
      ?? shots.find((shot) => checked.includes(shot.id) && shot.src)
    : shots.find((shot) => shot.kind === "original" && shot.src)
  ) ?? null;

  function toggle(id: string) {
    setChecked((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  }

  function save() {
    const imageIds = mode === "logo-empty"
      ? null
      : checked;
    onSave({
      brandPresetId: brandPresetId ?? presets[0]?.id ?? null,
      corner,
      size,
      lightPad,
      imageIds,
      lastExportChoice: initial.lastExportChoice,
    });
  }

  const placement = logoUrl && !guide ? (
    <>
      <div className="pd-brand-row">
        <div className="pd-brand-logos" role="group" aria-label={t("detail.logoOverlay")}>
          {presets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className={preset.id === (brandPresetId ?? presets[0]?.id) ? "is-on" : ""}
              aria-pressed={preset.id === (brandPresetId ?? presets[0]?.id)}
              onClick={() => setBrandPresetId(preset.id)}
            >
              <img src={preset.logoUrl} alt="" />
            </button>
          ))}
        </div>
        <a href={settingsHref}>{t("detail.logoManage")}</a>
      </div>
      <span className="pd-opt-label">{t("detail.logoPosition")}</span>
      <div className="pd-corner-grid" role="group" aria-label={t("detail.logoPosition")}>
        {LOGO_CORNERS.map((pos) => (
          <button
            key={pos}
            type="button"
            className={corner === pos ? "is-on" : ""}
            data-pos={pos}
            data-testid={`logo-corner-${pos}`}
            aria-label={t(CORNER_KEY[pos])}
            aria-pressed={corner === pos}
            onClick={() => setCorner(pos)}
          >
            <i />
          </button>
        ))}
      </div>
      <span className="pd-opt-label">{t("detail.logoSize")}</span>
      <div className="pd-size-row" role="group" aria-label={t("detail.logoSize")}>
        {LOGO_SIZES.map((tier) => (
          <button
            key={tier}
            type="button"
            className={size === tier ? "is-on" : ""}
            data-testid={`logo-size-${tier}`}
            aria-pressed={size === tier}
            onClick={() => setSize(tier)}
          >
            {t(SIZE_KEY[tier])}
          </button>
        ))}
      </div>
      <label className="pd-plate-row">
        <input
          type="checkbox"
          data-testid="logo-pad"
          checked={lightPad}
          onChange={(event) => setLightPad(event.target.checked)}
        />
        {t("detail.logoPad")}
      </label>
    </>
  ) : null;

  return (
    <div className="pd-overlay-root" data-testid="logo-panel" data-mode={mode}>
      <button type="button" className="pd-dim" aria-label={t("detail.cancel")} onClick={onClose} />
      {guide ? (
        <div className="pd-sheet pd-guide-sheet" role="dialog" aria-modal="true" aria-labelledby="logo-panel-title">
          <h2 id="logo-panel-title">{t("detail.logoNoneTitle")}</h2>
          <p>{mode === "no-logo-shots" ? t("detail.logoNoneBody") : t("detail.logoNoneEmptyBody")}</p>
          <div className="pd-sheet-actions">
            {mode === "no-logo-shots" ? (
              <a className="pd-btn pd-btn-primary" href={settingsHref} data-testid="logo-settings-link">
                {t("detail.logoGoSettings")}
              </a>
            ) : (
              <AiEditLink projectId={projectId} variant="primary" testId="logo-panel-studio" title={t("detail.openStudioTitle")}>
                {t("detail.aiEdit")}
              </AiEditLink>
            )}
            {mode === "no-logo-empty" && (
              <a className="pd-btn pd-btn-outline" href={settingsHref} data-testid="logo-settings-link">
                {t("detail.logoGoSettings")}
              </a>
            )}
            <button type="button" className="pd-btn pd-btn-outline" data-testid="logo-cancel" onClick={onClose}>
              {t("detail.cancel")}
            </button>
          </div>
        </div>
      ) : (
        <div className="pd-sheet pd-logo-sheet" role="dialog" aria-modal="true" aria-labelledby="logo-panel-title">
          <div className="pd-logo-sheet-grid">
            <div className="pd-logo-preview">
              {previewShot?.src && (
                <div className="pd-logo-stage">
                  <div
                    className="pd-logo-frame"
                    style={{
                      aspectRatio: `${frame.width} / ${frame.height}`,
                      ["--pd-logo-ar" as string]: frame.width / Math.max(1, frame.height),
                    }}
                  >
                    <img
                      src={previewShot.src}
                      alt={previewShot.alt}
                      onLoad={(event) => {
                        const img = event.currentTarget;
                        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                          setFrame({ width: img.naturalWidth, height: img.naturalHeight });
                        }
                      }}
                    />
                    {logoUrl && (
                      <LogoMark
                        logoUrl={logoUrl}
                        corner={corner}
                        size={size}
                        lightPad={lightPad}
                        frameWidth={frame.width}
                        frameHeight={frame.height}
                      />
                    )}
                  </div>
                </div>
              )}
            </div>
            <div className="pd-logo-side">
              <h2 id="logo-panel-title">{t("detail.logoPanelTitle")}</h2>
              <p className="pd-help">
                {mode === "logo-shots"
                  ? t("detail.logoCleanNote")
                  : mode === "logo-originals"
                    ? t("detail.logoOriginalNote")
                    : t("detail.logoEmptyNote")}
              </p>
              {placement}
              {mode === "logo-shots" && (
                <>
                  <span className="pd-opt-label">{t("detail.logoApply")}</span>
                  <div className="pd-apply-thumbs">
                    {shots.map((shot) => {
                      const on = checked.includes(shot.id);
                      return (
                        <button
                          key={shot.id}
                          type="button"
                          className={on ? "is-on" : ""}
                          data-testid="logo-apply"
                          data-shot-id={shot.id}
                          aria-pressed={on}
                          onClick={() => toggle(shot.id)}
                        >
                          {shot.src && <img src={shot.src} alt="" loading="lazy" />}
                          {shot.kind === "original" && <span className="pd-mini-tag">{t("detail.originalBadge")}</span>}
                          {on && (
                            <span className="pd-tick" aria-hidden="true">
                              <Check size={10} strokeWidth={2.6} />
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <p className="pd-help">{t("detail.logoApplyHint")}</p>
                </>
              )}
              <div className="pd-sheet-actions">
                {mode === "logo-shots" ? (
                  <button type="button" className="pd-btn pd-btn-primary" data-testid="logo-save" disabled={saving} onClick={save}>
                    {t("detail.logoSave")}
                  </button>
                ) : (
                  <AiEditLink projectId={projectId} variant="primary" testId="logo-panel-studio" title={t("detail.openStudioTitle")}>
                    {t("detail.aiEdit")}
                  </AiEditLink>
                )}
                {mode !== "logo-shots" && (
                  <button type="button" className="pd-btn pd-btn-outline" data-testid="logo-save" disabled={saving} onClick={save}>
                    {t("detail.logoSaveFirst")}
                  </button>
                )}
                <button type="button" className="pd-btn pd-btn-outline" data-testid="logo-cancel" onClick={onClose}>
                  {t("detail.cancel")}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
