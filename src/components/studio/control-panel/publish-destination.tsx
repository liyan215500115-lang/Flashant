"use client";

import { Globe } from "lucide-react";
import { Select, SelectTrigger, SelectPopover, SelectItem } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { useT } from "@/components/i18n-provider";
import { PLATFORM_LIST, PUBLISHABLE_PLATFORMS, type PlatformImageSpec } from "@/lib/platform-specs";
import { usePlatformSpec } from "@/lib/use-platform-specs";

function LocalizedSelectItem({ spec }: { spec: PlatformImageSpec }) {
  const localized = usePlatformSpec(spec);
  return <SelectItem value={spec.platform}>{localized.localizedName}</SelectItem>;
}

interface PublishDestinationProps {
  value: string;
  onChange: (platform: string) => void;
  language?: string;
  onLanguageChange?: (lang: string) => void;
  className?: string;
}

export function PublishDestination({ value, onChange, language, onLanguageChange, className }: PublishDestinationProps) {
  const { t } = useT();
  const spec = value ? PLATFORM_LIST.find((p) => p.platform === value) : undefined;
  const langs = spec?.languages ?? [];

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300">{t("generate.platformLabel")}</span>
      <Select value={value} onValueChange={(v) => { if (v !== null) onChange(v); }}>
        <SelectTrigger
          renderValue={(v) => {
            const key = `platforms.${v}.name`;
            const localized = t(key);
            return localized !== key ? localized : PLATFORM_LIST.find((p) => p.platform === v)?.name ?? v;
          }}
        />
        <SelectPopover>
          <SelectItem value="">{t("generate.platformNone")}</SelectItem>
          {PUBLISHABLE_PLATFORMS.map((p) => (
            <LocalizedSelectItem key={p.platform} spec={p} />
          ))}
        </SelectPopover>
      </Select>

      {/* Language selector — shown when platform has multiple languages */}
      {langs.length > 0 && onLanguageChange && (
        <div className="flex flex-col gap-1.5 mt-1">
          <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 flex items-center gap-1">
            <Globe size={10} />
            {t("generate.languageLabel")}
          </span>
          <Select value={language ?? langs[0].code} onValueChange={(v) => { if (v !== null) onLanguageChange(v); }}>
            <SelectTrigger renderValue={(v) => langs.find((l) => l.code === v)?.label ?? v} />
            <SelectPopover>
              {langs.map((lang) => (
                <SelectItem key={lang.code} value={lang.code}>
                  {lang.label}
                </SelectItem>
              ))}
            </SelectPopover>
          </Select>
        </div>
      )}
    </div>
  );
}
