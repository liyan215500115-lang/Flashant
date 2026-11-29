"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useT } from "@/components/i18n-provider";
import { fillTemplate } from "@/lib/generated-image-display";
import { parseProjectReturn } from "@/lib/logo-overlay";

export function SettingsReturnBar() {
  const params = useSearchParams();
  const target = parseProjectReturn(params.get("return"));
  const { t } = useT();
  const [name, setName] = useState("");

  useEffect(() => {
    if (!target) return;
    let cancel = false;
    void fetch(`/api/products/${target.projectId}`)
      .then(async (res) => (res.ok ? res.json() : null))
      .then((data) => {
        const title = typeof data?.project?.title === "string" ? data.project.title : "";
        if (!cancel && title) setName(title);
      })
      .catch(() => {});
    return () => {
      cancel = true;
    };
  }, [target]);

  if (!target) return null;
  const label = name || t("settings.logoReturnFallback");

  return (
    <div className="mb-5 flex flex-wrap items-center gap-3 rounded-lg bg-zinc-100 px-3.5 py-3" data-testid="settings-return-bar">
      <p className="m-0 min-w-[12rem] flex-1 text-sm text-zinc-900">
        {fillTemplate(t("settings.logoReturn"), { name: label })}
      </p>
      <a
        href={target.href}
        data-testid="settings-return-link"
        className="inline-flex h-9 items-center rounded-lg bg-[#2563eb] px-3 text-sm font-medium text-white no-underline"
      >
        {t("settings.logoReturnAction")}
      </a>
    </div>
  );
}
