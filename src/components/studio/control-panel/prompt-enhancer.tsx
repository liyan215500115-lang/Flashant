"use client";

import { Wand2, Loader2, Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import { useT } from "@/components/i18n-provider";

interface PromptEnhancerProps {
  imageUrl: string | null;
  loading: boolean;
  modelWritten: boolean;
  onEnhance: () => void;
  className?: string;
}

export function PromptEnhancer({
  imageUrl,
  loading,
  modelWritten,
  onEnhance,
  className,
}: PromptEnhancerProps) {
  const { locale } = useT();
  const disabled = !imageUrl || loading;

  return (
    <button
      type="button"
      onClick={onEnhance}
      disabled={disabled}
      className={cn(
        "relative w-full flex items-center justify-center gap-2 rounded-xl border-2 border-dashed px-4 py-2.5 text-xs font-semibold transition-all duration-300",
        disabled
          ? "border-zinc-200 dark:border-zinc-700 text-zinc-300 dark:text-zinc-600 cursor-not-allowed"
          : "border-amber-300 dark:border-amber-700 bg-amber-50/50 dark:bg-amber-950/20 text-amber-700 dark:text-amber-400 hover:border-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30 hover:shadow-sm cursor-pointer animate-in fade-in",
        className
      )}
    >
      {loading ? (
        <>
          <Loader2 size={15} className="animate-spin text-amber-500" />
          <span className="bg-gradient-to-r from-amber-600 to-orange-600 bg-clip-text text-transparent">
            {locale === "zh" ? "正在分析产品并生成提示词..." : "Analyzing product & writing prompt..."}
          </span>
        </>
      ) : modelWritten ? (
        <>
          <Sparkles size={15} className="text-amber-500" />
          <span className="bg-gradient-to-r from-amber-600 to-orange-600 bg-clip-text text-transparent">
            {locale === "zh" ? "重新智能生成" : "Regenerate AI Prompt"}
          </span>
        </>
      ) : (
        <>
          <Wand2 size={15} className="text-amber-500" />
          <span className="bg-gradient-to-r from-amber-600 to-orange-600 bg-clip-text text-transparent">
            {locale === "zh" ? "AI 智能写提示词" : "AI Auto-Write Prompt"}
          </span>
        </>
      )}
    </button>
  );
}
