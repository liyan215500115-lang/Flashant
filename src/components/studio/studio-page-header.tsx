"use client";

import { ArrowUpRight } from "lucide-react";
import { useT } from "@/components/i18n-provider";
import "./studio-page-header.css";

export function StudioPageHeader({
  editing,
  projectId,
}: {
  editing: boolean;
  projectId: string | null;
}) {
  const { t } = useT();
  return (
    <header className="studio-page-head" data-testid="studio-page-head">
      <div className="studio-page-head-row">
        <h1>{editing ? t("studio.editingTitle") : t("studio.title")}</h1>
        {projectId ? (
          <a className="studio-view-project" href={`/projects/${projectId}`} data-testid="view-project">
            {t("studio.viewProject")}
            <ArrowUpRight size={14} strokeWidth={1.8} aria-hidden="true" />
          </a>
        ) : null}
      </div>
      <p className="studio-page-lede">{t("studio.desc")}</p>
    </header>
  );
}
