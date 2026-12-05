"use client";

import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";
import { useT } from "@/components/i18n-provider";
import { creditsForImages } from "@/lib/generate/generation-cost";
import { SINGLE_IMAGE_RUN_MAX } from "@/lib/generate/single-image-quantity";

interface QuantitySliderProps {
  value: number;
  onChange: (value: number) => void;
  max?: number;
  engineType?: string;
  outputSize?: string;
  className?: string;
}

export function QuantitySlider({
  value,
  onChange,
  max = SINGLE_IMAGE_RUN_MAX,
  engineType = "vega",
  outputSize = "1024",
  className,
}: QuantitySliderProps) {
  const { t } = useT();
  const credits = creditsForImages(engineType, outputSize, value);

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300">{t("generate.quantityLabel")}</span>
        <span className="text-sm text-zinc-500 dark:text-zinc-400 tabular-nums">{t("generate.quantityUnit").replace("{count}", String(value))}</span>
      </div>
      <Slider
        value={[value]}
        onValueChange={(v) => onChange(Array.isArray(v) ? v[0] : v)}
        min={1}
        max={max}
        step={1}
        className="mt-1"
      />
      <div className="flex justify-between text-xs text-zinc-400 dark:text-zinc-500">
        <span>1</span>
        <span data-testid="quantity-max-end">{t("generate.quantityMaxEnd").replace("{max}", String(max))}</span>
      </div>
      <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400" data-testid="quantity-run-cap">
        {t("generate.quantityRunCap").replace("{max}", String(max))}
      </p>
      {value >= 1 && (
        <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400" data-testid="quantity-charge-preview">
          {t("generate.chargePreview").replace("{count}", String(value)).replace("{credits}", String(credits))}
        </p>
      )}
    </div>
  );
}
