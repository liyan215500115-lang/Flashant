"use client";

import { useT } from "@/components/i18n-provider";

export interface PosterTagDraft {
  en: string;
  cn: string;
}

const INPUT = "w-full rounded-md border border-zinc-200 px-2 py-1 text-[10px] placeholder:text-zinc-300 focus:border-brand-500 focus:outline-none";

/**
 * Optional type controls for detail images.
 * Fields start empty. Placeholders are hints only.
 * The letters follow 目标语种. There is no second language picker,
 * no template choice, and no series name.
 */
export function PosterFields(props: {
  enabled: boolean;
  onEnabled: (value: boolean) => void;
  title: string;
  dek: string;
  tags: PosterTagDraft[];
  onTitle: (value: string) => void;
  onDek: (value: string) => void;
  onTag: (index: number, field: "en" | "cn", value: string) => void;
  canReapply: boolean;
  reapplying: boolean;
  onReapply: () => void;
}) {
  const { t } = useT();

  return (
    <div className="mb-3 rounded-lg border border-zinc-200 px-2.5 py-2" data-testid="poster-fields">
      <label className="flex items-center gap-2 cursor-pointer">
        <input
          type="checkbox"
          data-testid="poster-toggle"
          checked={props.enabled}
          onChange={(event) => props.onEnabled(event.target.checked)}
          className="w-3.5 h-3.5 rounded accent-brand-600"
        />
        <span className="text-xs font-medium text-zinc-700">{t("studio.poster.toggle")}</span>
      </label>
      <p className="mt-1 text-[10px] leading-relaxed text-zinc-400">
        {props.enabled ? t("studio.poster.onHint") : t("studio.poster.offHint")}
      </p>
      {props.enabled && (
        <div className="mt-2 space-y-2">
          <p className="text-[10px] leading-relaxed text-zinc-400">{t("studio.poster.scope")}</p>
          <label className="block">
            <span className="mb-0.5 block text-[10px] text-zinc-500">{t("studio.poster.fieldTitle")}</span>
            <input data-testid="poster-title" value={props.title} onChange={(event) => props.onTitle(event.target.value)} placeholder={t("studio.poster.titlePlaceholder")} className={INPUT} />
          </label>
          <label className="block">
            <span className="mb-0.5 block text-[10px] text-zinc-500">{t("studio.poster.dek")}</span>
            <input data-testid="poster-dek" value={props.dek} onChange={(event) => props.onDek(event.target.value)} placeholder={t("studio.poster.dekPlaceholder")} className={INPUT} />
          </label>
          <div>
            <span className="mb-1 block text-[10px] text-zinc-500">{t("studio.poster.tags")}</span>
            <div className="space-y-1">
              {props.tags.map((tag, index) => (
                <div key={index} className="grid grid-cols-2 gap-1">
                  <label className="block">
                    <span className="mb-0.5 block text-[10px] text-zinc-400">{t("studio.poster.tagEn")}</span>
                    <input
                      data-testid={`poster-tag-en-${index}`}
                      value={tag.en}
                      onChange={(event) => props.onTag(index, "en", event.target.value)}
                      placeholder={t("studio.poster.tagEnPlaceholder")}
                      aria-label={`${t("studio.poster.tagEn")} ${index + 1}`}
                      className={INPUT}
                    />
                  </label>
                  <label className="block">
                    <span className="mb-0.5 block text-[10px] text-zinc-400">{t("studio.poster.tagCn")}</span>
                    <input
                      data-testid={`poster-tag-cn-${index}`}
                      value={tag.cn}
                      onChange={(event) => props.onTag(index, "cn", event.target.value)}
                      placeholder={t("studio.poster.tagCnPlaceholder")}
                      aria-label={`${t("studio.poster.tagCn")} ${index + 1}`}
                      className={INPUT}
                    />
                  </label>
                </div>
              ))}
            </div>
          </div>
          <p className="text-[10px] leading-relaxed text-zinc-400">{t("studio.poster.emptyHint")}</p>
          <button
            type="button"
            data-testid="poster-reapply"
            disabled={!props.canReapply || props.reapplying}
            onClick={props.onReapply}
            className="w-full rounded-md border border-zinc-200 px-2 py-1 text-[10px] text-zinc-600 disabled:opacity-40"
          >
            {props.reapplying ? t("studio.poster.reapplying") : t("studio.poster.reapply")}
          </button>
        </div>
      )}
    </div>
  );
}
