"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { Plus, AlertTriangle, Loader2, ChevronRight, FolderOpen } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { StudioControlPanel } from "@/components/studio/control-panel";
import { StudioPreviewCanvas } from "@/components/studio/preview-canvas";
import { StudioDetailPanel } from "@/components/studio/detail-panel";
import { StudioPageHeader } from "@/components/studio/studio-page-header";
import { useT } from "@/components/i18n-provider";
import { generationPlatformSpec } from "@/lib/platform-specs";
import { toast } from "sonner";
import { loadProjectWithRetry } from "@/lib/project-load";
import { restoreStudioSession, studioDetailPanelVisible } from "@/lib/studio-session";
import { refreshWorkbenchQuota, type QuotaSnapshot } from "@/lib/quota-display";
import { singleImageEngineType } from "@/lib/generate/pack-engine";
import { studioPackBasePrompt } from "@/lib/studio-pack-session";
import { styleSelectionPatch } from "@/lib/studio/style-selection";
import {
  presentStudioSettlement,
  recoverStudioGeneration,
  studioFailureCopy,
  type StudioProjectSnapshot,
} from "@/lib/studio-generate-client";

interface ProductImage {
  id: string;
  originalUrl: string;
  fileName: string;
  mimeType: string;
}

interface PreviewImage {
  id: string;
  url: string;
  promptUsed?: string;
}

function hashStr(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0;
  }
  return Math.abs(hash);
}

export default function StudioPage() {
  const { t, locale } = useT();
  const searchParams = useSearchParams();
  const existingId = searchParams.get("projectId");
  const [projectId, setProjectId] = useState<string | null>(existingId);
  const projectIdRef = useRef<string | null>(existingId);
  const creatingRef = useRef<Promise<string | null> | null>(null);
  const [projectCreating, setProjectCreating] = useState(false);
  const [projectError, setProjectError] = useState("");
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [selectedImage, setSelectedImage] = useState<ProductImage | null>(null);
  const [sourceImages, setSourceImages] = useState<ProductImage[]>([]);
  const [activeStyle, setActiveStyle] = useState<string | null>(null);
  const [productName, setProductName] = useState("");
  const [prompt, setPrompt] = useState("");
  const [engineType, setEngineType] = useState("vega");
  const [outputSize, setOutputSize] = useState("1024");
  const [targetPlatform, setTargetPlatform] = useState("SHOPIFY");
  const [targetLanguage, setTargetLanguage] = useState("en");
  const [brandPresetId, setBrandPresetId] = useState<string | null>(null);
  const [styleReferenceUrl, setStyleReferenceUrl] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationError, setGenerationError] = useState("");
  const [loadedDetailResults, setLoadedDetailResults] = useState<Array<{key:string; url:string; label:string; rawUrl:string}>>([]);
  const [loadedDetailFailures, setLoadedDetailFailures] = useState<Array<{ key: string; reason: string }>>([]);
  const [loadedPackSummary, setLoadedPackSummary] = useState("");
  const projectVisible = useRef(false);
  const localeRef = useRef(locale);
  localeRef.current = locale;

  // Sync product name to project title (debounced)
  function handleProductNameChange(name: string) {
    setProductName(name);
    if (projectId && name.trim()) {
      fetch(`/api/products/${projectId}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: name }),
      }).catch(() => {});
    }
  }

  const [accessoryImages, setAccessoryImages] = useState<ProductImage[]>([]);
  const [latestImage, setLatestImage] = useState<PreviewImage | null>(null);
  const [generationHistory, setGenerationHistory] = useState<PreviewImage[]>([]);
  const [quotaUsed, setQuotaUsed] = useState(0);
  const [quotaLimit, setQuotaLimit] = useState(0);
  const [quotaTier, setQuotaTier] = useState<string | null>(null);
  const [allotmentConfigured, setAllotmentConfigured] = useState(false);
  const [quotaLoading, setQuotaLoading] = useState(true);
  const quotaRef = useRef<QuotaSnapshot | null>(null);

  const refreshQuota = useCallback((reason?: "settle") => {
    const baseline = reason === "settle" ? quotaRef.current : null;
    void refreshWorkbenchQuota({
      fetchQuota: async () => {
        const response = await fetch("/api/quota");
        if (!response.ok) throw new Error("quota");
        return response.json();
      },
      apply: (quota) => {
        quotaRef.current = quota;
        setQuotaUsed(quota.used);
        setQuotaLimit(typeof quota.limit === "number" ? quota.limit : 0);
        setQuotaTier(quota.tier ?? null);
        setAllotmentConfigured(quota.allotmentConfigured === true);
        setQuotaLoading(false);
      },
      untilDiffersFrom: baseline,
    });
  }, []);

  async function ensureProject(): Promise<string | null> {
    if (projectIdRef.current) return projectIdRef.current;
    if (creatingRef.current) return creatingRef.current;
    const pending = (async () => {
      setProjectError("");
      try {
        const res = await fetch("/api/products", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: productName || "" }),
        });
        if (!res.ok) {
          const err = await res.json().catch(() => ({}));
          throw new Error(err.error || `Failed (${res.status})`);
        }
        const data = await res.json();
        if (!data.project?.id) throw new Error("Invalid server response");
        projectIdRef.current = data.project.id;
        setProjectId(data.project.id);
        return data.project.id as string;
      } catch (err) {
        setProjectError(err instanceof Error ? err.message : t("studio.projectError"));
        return null;
      }
    })();
    creatingRef.current = pending;
    try {
      return await pending;
    } finally {
      creatingRef.current = null;
    }
  }

  async function createProject() {
    setProjectCreating(true);
    await ensureProject();
    setProjectCreating(false);
  }

  useEffect(() => {
    let cancelled = false;
    refreshQuota();
    if (existingId) {
      // A projectId that arrives after the first paint must still restore this
      // project. A blank draft created before that id was visible must not win.
      projectIdRef.current = existingId;
      setProjectId(existingId);
      setProjectCreating(false);
      setProjectError("");
      projectVisible.current = false;
      setSelectedImage(null);
      setSourceImages([]);
      setLatestImage(null);
      setGenerationHistory([]);
      setLoadedDetailResults([]);
      setLoadedDetailFailures([]);
      setLoadedPackSummary("");
      void loadProjectWithRetry({
        hasVisibleProject: () => projectVisible.current,
        fetchProject: async () => {
          const response = await fetch(`/api/products/${existingId}`);
          if (!response.ok) throw new Error("Failed to fetch");
          const body = await response.json();
          if (!body?.project?.id) return null;
          return body.project;
        },
      }).then((loaded) => {
        if (cancelled) return;
        if (!loaded.ok) {
          if (!loaded.keepVisible) setProjectError("项目加载失败，请检查链接是否有效");
          return;
        }
        projectVisible.current = true;
        setProjectError("");
        const session = restoreStudioSession(loaded.project, localeRef.current);
        setProjectId(session.projectId);
        setSourceImages(session.sourceImages);
        setSelectedImage(session.selectedImage);
        if (session.productName) setProductName(session.productName);
        if (session.engine.engine === "vega") {
          setEngineType("vega");
        }
        setLatestImage(session.latestImage);
        setGenerationHistory(session.generationHistory);
        setLoadedDetailResults(session.detailResults);
        setLoadedDetailFailures(session.detailFailures);
        setLoadedPackSummary(session.packSummary);
      });
      return () => {
        cancelled = true;
      };
    }
  }, [existingId, refreshQuota]);

  // Cleanup polling timer on unmount
  useEffect(() => {
    return () => {
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
    };
  }, []);

  const pollTask = useCallback(
    async (taskId: string) => {
      const MAX_POLLS = 40;
      let polls = 0;

      const poll = async (): Promise<void> => {
        if (polls >= MAX_POLLS) { setIsGenerating(false); return; }
        polls++;
        try {
          const res = await fetch(`/api/tasks/${taskId}`);
          const data = await res.json();
          if (data.result?.url || data.task?.status === "SUCCEEDED") {
            if (data.result?.url) {
              const preview = { id: data.result.id, url: data.result.url, promptUsed: prompt };
              setLatestImage(preview);
              setGenerationHistory((prev) => {
                const next = [preview, ...prev.filter((h) => h.id !== preview.id)];
                return next.slice(0, 12);
              });
              toast.success(t("generate.success"));
              refreshQuota("settle");
            }
            setGenerationError("");
            setIsGenerating(false);
            return;
          }
          if (data.task?.status === "FAILED") {
            const copy = studioFailureCopy({
              reason: data.task.errorMessage,
              creditsRefunded: typeof data.creditsRefunded === "boolean" ? data.creditsRefunded : null,
              t,
              locale,
            });
            setGenerationError(copy);
            toast.error(copy);
            setIsGenerating(false);
            return;
          }
          if (data.poll) { pollTimerRef.current = setTimeout(() => { poll(); }, data.nextPollMs ?? 3000); }
          else { setIsGenerating(false); }
        } catch {
          if (polls < MAX_POLLS) {
            pollTimerRef.current = setTimeout(() => { poll(); }, 3000);
            return;
          }
          const copy = t("error.generateUnchecked");
          setGenerationError(copy);
          toast.error(copy);
          setIsGenerating(false);
        }
      };
      poll();
    },
    [prompt, t, locale, refreshQuota]
  );

  async function handleGenerate() {
    if (!selectedImage || isGenerating) return;

    const pid = projectIdRef.current ?? await ensureProject();
    if (!pid) return;

    setIsGenerating(true);
    setGenerationError("");
    const startedAt = Date.now();

    const showFailure = (copy: string) => {
      setGenerationError(copy);
      toast.error(copy);
    };

    const showRecoveredImage = (image: { id: string; url: string; promptUsed?: string }) => {
      const preview = { id: image.id, url: image.url, promptUsed: image.promptUsed || prompt };
      setLatestImage(preview);
      setGenerationHistory((prev) => {
        const next = [preview, ...prev.filter((item) => item.id !== preview.id)];
        return next.slice(0, 12);
      });
      setGenerationError("");
      toast.success(t("generate.success"));
      refreshQuota("settle");
    };

    const loadSnapshot = async (): Promise<StudioProjectSnapshot | null> => {
      const response = await fetch(`/api/products/${pid}`);
      if (!response.ok) throw new Error("Failed to fetch");
      const body = await response.json();
      return body?.project ?? null;
    };

    const reconcile = async (
      response: { message?: string | null; error?: string | null; creditsRefunded?: boolean | null; taskId?: string } | null,
    ) => {
      const settled = await recoverStudioGeneration({
        startedAt,
        fetchProject: loadSnapshot,
        timeoutMs: response ? 0 : 180_000,
        untilDeadline: !response,
      });
      if (settled.outcome === "success") {
        showRecoveredImage(settled.image);
        setIsGenerating(false);
        return;
      }
      if (settled.outcome === "pending" && settled.taskId) {
        pollTask(settled.taskId);
        return;
      }
      const presented = presentStudioSettlement({ settled, response, t, locale });
      showFailure(presented.banner);
      setIsGenerating(false);
    };

    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageProjectId: pid!,
          productImageId: selectedImage.id,
          prompt,
          title: productName,
          numOutputs: 1,
          engineType: singleImageEngineType({ selectedEngine: engineType }),
          outputSize,
          targetPlatform,
          targetLanguage,
          brandPresetId: brandPresetId || undefined,
          referenceImageUrl: styleReferenceUrl || undefined,
        }),
      });
      const data = await res.json().catch(() => null);
      const urls: Array<{ id: string; url: string }> = data?.status === "succeeded"
        ? (data.urls ?? (data.url ? [{ id: data.generatedImageId, url: data.url }] : []))
        : [];
      if (data?.status === "succeeded" && urls.length > 0) {
        const newPreviews = urls.map((u) => ({ id: u.id, url: u.url, promptUsed: prompt }));
        setLatestImage(newPreviews[0]);
        setGenerationHistory((prev) => {
          const ids = new Set(newPreviews.map((p) => p.id));
          const next = [...newPreviews, ...prev.filter((h) => !ids.has(h.id))];
          return next.slice(0, 12);
        });
        setGenerationError("");
        toast.success(t("generate.success"));
        refreshQuota("settle");
      } else if (data?.taskId && data.error !== "generation_failed") {
        pollTask(data.taskId);
        return; // polling manages its own setIsGenerating(false)
      } else {
        await reconcile(data);
        return;
      }
    } catch {
      await reconcile(null);
      return;
    }
    setIsGenerating(false);
  }

  function handleImageChange(image: ProductImage) {
    if (selectedImage && selectedImage.id !== image.id) {
      setLatestImage(null);
      setGenerationHistory([]);
      setLoadedDetailResults([]);
      setLoadedDetailFailures([]);
      setLoadedPackSummary("");
    }
    setSelectedImage(image);
  }

  return (
    <div className="max-w-[1400px] mx-auto px-8 py-6 flex flex-col gap-6 h-full">
      <StudioPageHeader editing={Boolean(existingId)} projectId={projectId} />

      <div className="flex gap-8 flex-1 min-h-0">
        {/* ── Left panel ── */}
        <div className="w-[340px] flex-shrink-0">
          {projectCreating ? (
            <div className="flex items-center justify-center gap-2.5 h-64 text-sm text-zinc-400 dark:text-zinc-500 bg-white dark:bg-zinc-800/50 rounded-xl border border-zinc-200/70 dark:border-zinc-700/70">
              <Loader2 size={16} className="animate-spin text-brand-500" />
              {t("studio.preparing")}
            </div>
          ) : projectError ? (
            <div className="flex flex-col items-center justify-center gap-4 h-64 p-6 rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/20">
              <AlertTriangle size={28} className="text-red-500 dark:text-red-400" strokeWidth={1.5} />
              <p className="text-sm font-medium text-red-700 dark:text-red-300 text-center">{projectError}</p>
              <Button variant="outline" size="sm" onClick={createProject} className="gap-1.5">
                <Plus size={14} />
                {t("studio.retry")}
              </Button>
            </div>
          ) : (
            <StudioControlPanel
              projectId={projectId}
              selectedImage={selectedImage}
              sourceImages={sourceImages}
              prompt={prompt}
              productName={productName}
              engineType={engineType}
              outputSize={outputSize}
              targetPlatform={targetPlatform}
              targetLanguage={targetLanguage}
              brandPresetId={brandPresetId}
              isGenerating={isGenerating}
              activeStyle={activeStyle}
              onImageChange={handleImageChange}
              onAccessoryUpload={(img) => setAccessoryImages((prev) => [...prev, img])}
              accessoryImages={accessoryImages}
              onPromptChange={setPrompt}
              onProductNameChange={handleProductNameChange}
              onEngineChange={setEngineType}
              onOutputSizeChange={setOutputSize}
              resolveProjectId={ensureProject}
              onPlatformChange={(p) => {
                setTargetPlatform(p);
                const spec = generationPlatformSpec(p);
                if (spec?.languages?.[0]) setTargetLanguage(spec.languages[0].code);
              }}
              onLanguageChange={setTargetLanguage}
              onBrandPresetChange={setBrandPresetId}
              onStyleChange={(key, nextPrompt) => {
                const next = styleSelectionPatch(prompt, key, nextPrompt);
                setActiveStyle(next.activeStyle);
                if (key) setPrompt(next.prompt);
              }}
              onStyleReferenceChange={setStyleReferenceUrl}
              onGenerate={handleGenerate}
            />
          )}
        </div>

        {/* ── Right panel ── */}
        <div className="flex-1 min-w-0 flex flex-col gap-6">
          <StudioPreviewCanvas
            isGenerating={isGenerating}
            latestImage={latestImage}
            generationHistory={generationHistory}
            onHistorySelect={(img) => setLatestImage(img)}
            projectId={projectId}
            quotaUsed={quotaUsed}
            quotaLimit={quotaLimit}
            quotaTier={quotaTier}
            allotmentConfigured={allotmentConfigured}
            quotaLoading={quotaLoading}
            generationError={generationError}
            onDismissError={() => setGenerationError("")}
          />

          {selectedImage && studioDetailPanelVisible({
            projectId,
            hasSelectedImage: true,
            hasLatestImage: Boolean(latestImage),
            detailResultCount: loadedDetailResults.length,
            packSummary: loadedPackSummary,
            failureCount: loadedDetailFailures.length,
          }) && (
            <StudioDetailPanel
              projectId={projectId}
              productImageId={selectedImage.id}
              basePrompt={studioPackBasePrompt(prompt)}
              productName={productName}
              sceneStyle={activeStyle || undefined}
              referenceImageUrl={latestImage?.url || selectedImage.originalUrl}
              styleReferenceUrl={styleReferenceUrl}
              targetLanguage={targetPlatform ? targetLanguage : undefined}
              interfaceLanguage={locale}
              referenceHasPerson={
                activeStyle === "in_use" ||
                /模特|人物|人脸|面部|手部|皮肤|佩戴|穿着|涂抹|person|people|model|face|wearing|worn/i.test(
                  `${prompt} ${latestImage?.promptUsed ?? ""}`,
                )
              }
              targetPlatform={targetPlatform}
              outputSize={outputSize}
              engineType={engineType}
              initialResults={loadedDetailResults}
              initialFailures={loadedDetailFailures}
              initialSummary={loadedPackSummary}
              onViewShot={(shot) => {
                setLatestImage(shot);
                setGenerationHistory((prev) => {
                  const next = [shot, ...prev.filter((item) => item.id !== shot.id || item.url !== shot.url)];
                  return next.slice(0, 12);
                });
              }}
              onPackSettled={() => {
                refreshQuota("settle");
              }}
            />
          )}

          {latestImage && projectId && (
            <Link
              href={`/projects/${projectId}${styleReferenceUrl && /^https?:\/\//i.test(styleReferenceUrl) ? `?styleRef=${encodeURIComponent(styleReferenceUrl)}&styleSeed=${Math.abs(hashStr(projectId)) % 100000}&lockStyle=1` : ""}`}
              className="flex items-center justify-center gap-2 w-full rounded-xl bg-brand-50 py-3 text-sm font-medium text-brand-700 hover:bg-brand-100 transition-colors cursor-pointer">
              <FolderOpen size={16} />
              查看项目全部图片
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Detail image generator component ──
