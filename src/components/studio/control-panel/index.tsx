"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, Zap } from "lucide-react";
import { ImageUploadZone } from "@/components/product/image-upload-zone";
import { FlashantButton } from "@/components/product/flashant-button";
import { PublishDestination } from "./publish-destination";
import { BrandPresetSelector } from "./brand-preset-selector";
import { StylePicker } from "./style-picker";
import { PromptEnhancer } from "./prompt-enhancer";
import { useT } from "@/components/i18n-provider";
import { creditsPerSuccessfulImage } from "@/lib/generate/generation-cost";
import { OUTPUT_SIZE_OPTIONS } from "@/lib/generate/output-size";
import { MERCHANT_ENGINE_OPTIONS, packEngineType } from "@/lib/generate/pack-engine";
import { cn } from "@/lib/utils";
import { requestPromptEnhance } from "@/lib/studio/request-prompt-enhance";
import { isUneditedStyleTemplate, templateForStyleKey } from "@/lib/studio/style-template";

interface ProductImage {
  id: string; originalUrl: string; fileName: string; mimeType: string;
}

interface StudioControlPanelProps {
  projectId: string | null;
  resolveProjectId?: () => Promise<string | null>;
  selectedImage: ProductImage | null;
  sourceImages?: ProductImage[];
  prompt: string; productName: string;
  engineType: string; outputSize?: string; targetPlatform: string; targetLanguage: string;
  brandPresetId: string | null; isGenerating: boolean;
  activeStyle: string | null;
  onImageChange: (image: ProductImage) => void;
  onAccessoryUpload?: (image: ProductImage) => void;
  accessoryImages?: ProductImage[];
  onPromptChange: (prompt: string) => void;
  onProductNameChange: (name: string) => void;
  onEngineChange: (engine: string) => void;
  onOutputSizeChange?: (size: string) => void;
  onPlatformChange: (platform: string) => void;
  onLanguageChange: (language: string) => void;
  onBrandPresetChange: (presetId: string | null) => void;
  onStyleChange: (key: string, prompt: string) => void;
  onStyleReferenceChange?: (url: string | null) => void;
  onStyleReferenceUploaded?: () => void;
  onGenerate: () => void;
}

/** The same bolt used beside credits on the dashboard and billing screens. */
function EngineCredit({ credits }: { credits: number }) {
  return (
    <span className="inline-flex items-center gap-0.5 tabular-nums" data-testid="engine-credit">
      <Zap size={12} className="text-gold-500" strokeWidth={1.5} aria-hidden="true" />
      <span>{credits}</span>
    </span>
  );
}

function EngineSelect({
  value,
  outputSize,
  onChange,
}: {
  value: string;
  outputSize: string;
  onChange: (engine: string) => void;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const listId = useId();
  const selectedId = packEngineType(value);
  const selected = MERCHANT_ENGINE_OPTIONS.find((option) => option.value === selectedId) ?? MERCHANT_ENGINE_OPTIONS[0];

  return (
    <div className="relative">
      <button
        type="button"
        data-testid="engine-select"
        data-value={selected.value}
        aria-label={t("generate.engineLabel")}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((current) => !current)}
        className="flex w-full h-9 items-center gap-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 text-xs text-zinc-700 dark:text-zinc-200 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/10 transition-all"
      >
        <span className="min-w-0 flex-1 truncate text-left">{t(selected.labelKey)}</span>
        <EngineCredit credits={creditsPerSuccessfulImage(selected.value, outputSize)} />
        <ChevronDown size={14} className={cn("shrink-0 text-zinc-400 transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div
            id={listId}
            role="listbox"
            aria-label={t("generate.engineLabel")}
            className="absolute left-0 right-0 top-full z-20 mt-1 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 p-1 shadow-lg"
          >
            {MERCHANT_ENGINE_OPTIONS.map((option) => {
              const active = option.value === selected.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="option"
                  aria-selected={active}
                  data-testid="engine-option"
                  data-engine={option.value}
                  data-credits={String(creditsPerSuccessfulImage(option.value, outputSize))}
                  onClick={() => {
                    onChange(option.value);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs",
                    active
                      ? "bg-brand-600 text-white"
                      : "text-zinc-700 hover:bg-zinc-50 dark:text-zinc-200 dark:hover:bg-zinc-700",
                  )}
                >
                  {active ? <Check size={14} className="shrink-0" aria-hidden="true" /> : <span className="w-3.5 shrink-0" aria-hidden="true" />}
                  <span className="min-w-0 flex-1">{t(option.labelKey)}</span>
                  <EngineCredit credits={creditsPerSuccessfulImage(option.value, outputSize)} />
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

export function StudioControlPanel({
  projectId, resolveProjectId, selectedImage, sourceImages, prompt, productName,
  engineType, outputSize = "1024", targetPlatform, targetLanguage, brandPresetId, isGenerating,
  activeStyle, onImageChange, onAccessoryUpload, accessoryImages, onPromptChange,
  onProductNameChange, onEngineChange, onOutputSizeChange, onPlatformChange, onLanguageChange, onBrandPresetChange,
  onStyleChange, onStyleReferenceChange, onStyleReferenceUploaded, onGenerate,
}: StudioControlPanelProps) {
  const { t, locale } = useT();
  const [enhancing, setEnhancing] = useState(false);
  const [modelWritten, setModelWritten] = useState(false);
  const requestSeq = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const imageId = selectedImage?.id ?? null;
  const seenImageId = useRef<string | null>(imageId);

  function applyEnhanceResult(styleName: string | null, source: "model" | "template", enhanced: string) {
    if (source === "model" && enhanced) {
      onPromptChange(enhanced);
      setModelWritten(true);
      return;
    }
    setModelWritten(false);
    const fallback = templateForStyleKey(styleName, locale, engineType);
    if (fallback) onPromptChange(fallback);
  }

  async function runEnhance(styleName: string | null, includeNotes: boolean) {
    if (!selectedImage?.originalUrl) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const requestId = ++requestSeq.current;
    setEnhancing(true);
    setModelWritten(false);
    try {
      const result = await requestPromptEnhance({
        imageUrl: selectedImage.originalUrl,
        productImageId: selectedImage.id,
        productName,
        sellingPoints: includeNotes ? prompt : undefined,
        styleName: styleName ?? undefined,
        targetLanguage: locale,
      }, controller.signal);
      if (requestId !== requestSeq.current) return;
      applyEnhanceResult(styleName, result.source, result.enhanced);
    } catch {
      if (controller.signal.aborted || requestId !== requestSeq.current) return;
      applyEnhanceResult(styleName, "template", "");
    } finally {
      if (requestId === requestSeq.current) setEnhancing(false);
    }
  }

  function cancelEnhance() {
    abortRef.current?.abort();
    requestSeq.current += 1;
    setEnhancing(false);
  }

  function handleStyleChange(key: string, template: string) {
    if (!key) {
      cancelEnhance();
      onStyleChange("", prompt);
      return;
    }
    onStyleChange(key, template);
    if (selectedImage) void runEnhance(key, false);
  }

  useEffect(() => {
    const previous = seenImageId.current;
    seenImageId.current = imageId;
    if (!imageId || imageId === previous || !activeStyle) return;
    if (!isUneditedStyleTemplate(prompt, activeStyle, locale, engineType)) return;
    void runEnhance(activeStyle, false);
    // Only a new upload should auto-enhance. Style clicks call runEnhance themselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageId]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  return (
    <div className="flex flex-col gap-3.5">
      {/* ── Upload ── */}
      <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-700/70 shadow-sm p-4">
        <div className="flex items-center gap-2 mb-3">
          <div className="w-5 h-5 rounded-md bg-brand-50 flex items-center justify-center">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" className="text-brand-600" strokeWidth="2" strokeLinecap="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
          </div>
          <span className="text-xs font-semibold text-zinc-700">{t("studio.sectionProductImage")}</span>
        </div>
        <ImageUploadZone
          projectId={projectId}
          resolveProjectId={resolveProjectId}
          currentImage={selectedImage}
          allImages={sourceImages}
          onImageChange={onImageChange}
          onAccessoryUpload={onAccessoryUpload}
          accessoryImages={accessoryImages}
        />
      </div>

      {/* ── 导出规格 ── */}
      <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-700/70 shadow-sm p-4 flex flex-col gap-3.5">
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 rounded-md bg-brand-50 flex items-center justify-center">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" className="text-brand-600" strokeWidth="2" strokeLinecap="round"><rect x="3" y="3" width="18" height="18" rx="2"/><line x1="3" y1="9" x2="21" y2="9"/><line x1="9" y1="21" x2="9" y2="9"/></svg>
          </div>
          <span className="text-xs font-semibold text-zinc-700">{t("studio.sectionPublishSettings")}</span>
        </div>
        <PublishDestination value={targetPlatform} onChange={onPlatformChange} language={targetLanguage} onLanguageChange={onLanguageChange} />
        <BrandPresetSelector value={brandPresetId} onChange={onBrandPresetChange} />
      </div>

      {/* ── 生成设置 ── */}
      <div className="rounded-2xl bg-white dark:bg-zinc-900 border border-zinc-200/70 dark:border-zinc-700/70 shadow-sm p-4 flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <div className="w-5 h-5 rounded-md bg-brand-50 flex items-center justify-center">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" className="text-brand-600" strokeWidth="2" strokeLinecap="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26"/></svg>
          </div>
          <span className="text-xs font-semibold text-zinc-700">{t("studio.sectionGenerateSettings")}</span>
        </div>

        {/* Engine — one selector for the next single image and the next pack. */}
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-medium text-zinc-500">{t("generate.engineLabel")}</span>
          <EngineSelect value={engineType} outputSize={outputSize} onChange={onEngineChange} />
        </div>

        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-medium text-zinc-500">{t("generate.sizeLabel")}</span>
          <select
            value={outputSize}
            onChange={(e) => onOutputSizeChange?.(e.target.value)}
            aria-label={t("generate.sizeLabel")}
            className="w-full h-9 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 text-xs text-zinc-700 dark:text-zinc-200 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/10 transition-all"
          >
            {OUTPUT_SIZE_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>{t(`generate.size${option.id}`)}</option>
            ))}
          </select>
        </div>

        {/* Product name */}
        <div className="flex flex-col gap-1">
          <span className="text-[11px] font-medium text-zinc-500">{t("generate.productLabel")}</span>
          <input type="text" value={productName} onChange={(e) => onProductNameChange(e.target.value)}
            placeholder={t("generate.productPlaceholder")}
            className="w-full h-9 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 text-xs text-zinc-700 dark:text-zinc-200 placeholder:text-zinc-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/10 transition-all" />
        </div>

        {/* Style */}
        <StylePicker value={activeStyle} onChange={handleStyleChange} onReferenceImage={onStyleReferenceChange} onReferenceImageUploaded={onStyleReferenceUploaded} engineType={engineType} />

        {/* Prompt + AI enhancer */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-zinc-500">{t("generate.sellingPointsLabel")}</span>
          </div>
          <textarea value={prompt} onChange={(e) => onPromptChange(e.target.value)} rows={2}
            aria-busy={enhancing}
            placeholder={t("generate.sellingPointsPlaceholder")}
            className="w-full rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-3 py-2.5 text-xs text-zinc-700 dark:text-zinc-200 placeholder:text-zinc-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/10 transition-all resize-y min-h-[56px]" />
          <PromptEnhancer
            imageUrl={selectedImage?.originalUrl ?? null}
            loading={enhancing}
            modelWritten={modelWritten}
            onEnhance={() => { void runEnhance(activeStyle, true); }}
          />
        </div>
      </div>

      {/* CTA */}
      <FlashantButton onClick={() => { if (!enhancing) onGenerate(); }} loading={isGenerating} disabled={!selectedImage || isGenerating || enhancing}
        label={t("generate.generateCta")} loadingLabel={t("generate.generatingCta")} />
      <p className="text-center text-[11px] text-zinc-500 -mt-1">
        {t("generate.chargePreview").replace("{count}", "1").replace("{credits}", String(creditsPerSuccessfulImage(engineType, outputSize)))}
      </p>
      <p className="text-center text-[10px] text-zinc-400 -mt-2">{t("generate.mainImageHint")}</p>
    </div>
  );
}
