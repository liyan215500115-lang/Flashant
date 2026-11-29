"use client";

import { useEffect, useState } from "react";
import { useT } from "@/components/i18n-provider";
import { LogoMark } from "@/components/project/logo-mark";
import {
  initialExportChoice,
  type LogoCorner,
  type LogoExportChoice,
  type LogoSizeTier,
} from "@/lib/logo-overlay";

export function LogoChoiceSheet({
  kind,
  single,
  lastChoice,
  preview,
  onCancel,
  onConfirm,
}: {
  kind: "download" | "publish";
  single: boolean;
  lastChoice: LogoExportChoice | null;
  preview: {
    src: string;
    logoUrl: string;
    corner: LogoCorner;
    size: LogoSizeTier;
    lightPad: boolean;
  } | null;
  onCancel: () => void;
  onConfirm: (choice: LogoExportChoice) => void;
}) {
  const { t } = useT();
  const [choice, setChoice] = useState<LogoExportChoice>(() => initialExportChoice(kind, lastChoice));

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onCancel();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);

  const options: { id: LogoExportChoice; label: string; mini: boolean }[] = [
    {
      id: "clean",
      label: kind === "publish" ? t("detail.logoPublishClean") : t("detail.logoDownloadClean"),
      mini: false,
    },
    {
      id: "logo",
      label: kind === "publish" ? t("detail.logoPublishLogo") : t("detail.logoDownloadLogo"),
      mini: true,
    },
  ];
  if (kind === "download") {
    options.push({ id: "both", label: t("detail.logoDownloadBoth"), mini: false });
  }

  return (
    <div className="pd-overlay-root" data-testid="logo-choice" data-kind={kind}>
      <button type="button" className="pd-dim" aria-label={t("detail.cancel")} onClick={onCancel} />
      <div className="pd-sheet pd-choice-sheet" role="dialog" aria-modal="true" aria-labelledby="logo-choice-title">
        <h2 id="logo-choice-title">
          {kind === "publish"
            ? t("detail.logoPublishTitle")
            : single
              ? t("detail.logoDownloadOneTitle")
              : t("detail.logoDownloadTitle")}
        </h2>
        <p className="pd-help">
          {kind === "publish" ? t("detail.logoPublishHelp") : t("detail.logoDownloadHelp")}
        </p>
        <div className="pd-choice-list" role="radiogroup">
          {options.map((option) => {
            const on = choice === option.id;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={on}
                className={on ? "pd-choice is-on" : "pd-choice"}
                data-testid={`logo-choice-${option.id}`}
                data-checked={on ? "true" : "false"}
                onClick={() => setChoice(option.id)}
              >
                <span className="pd-radio" aria-hidden="true" />
                <span className="pd-choice-label">{option.label}</span>
                {option.mini && preview && (
                  <span className="pd-choice-mini" data-testid="logo-choice-preview">
                    <img src={preview.src} alt="" />
                    <LogoMark
                      logoUrl={preview.logoUrl}
                      corner={preview.corner}
                      size={preview.size}
                      lightPad={preview.lightPad}
                      frameWidth={1000}
                      frameHeight={1000}
                    />
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="pd-sheet-actions">
          <button
            type="button"
            className="pd-btn pd-btn-primary"
            data-testid="logo-choice-confirm"
            onClick={() => onConfirm(choice)}
          >
            {kind === "publish" ? t("detail.logoPublishAction") : t("detail.download")}
          </button>
          <button type="button" className="pd-btn pd-btn-outline" data-testid="logo-choice-cancel" onClick={onCancel}>
            {t("detail.cancel")}
          </button>
        </div>
      </div>
    </div>
  );
}
