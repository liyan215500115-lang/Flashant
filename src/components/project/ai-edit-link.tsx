import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** The studio href for an existing project. The query keeps this project instead of a new draft. */
export function projectStudioHref(projectId: string): string {
  return `/studio?projectId=${projectId}`;
}

const VARIANT_CLASS = {
  outline: "pd-btn pd-btn-studio",
  primary: "pd-btn pd-btn-primary pd-btn-studio",
  tile: "pd-shot-add",
  bar: "pd-shot-add-bar",
} as const;

/**
 * Studio navigation as a native anchor, not a button nested in a link and not
 * `next/link`. Link calls preventDefault and then soft-navigates; if that
 * transition hangs, the click never leaves the page. A plain anchor still
 * loads `/studio?projectId=` with a full document request.
 */
export function AiEditLink({
  projectId,
  className,
  children,
  variant = "outline",
  title,
  testId,
}: {
  projectId: string;
  className?: string;
  children: ReactNode;
  variant?: keyof typeof VARIANT_CLASS;
  title?: string;
  testId?: string;
}) {
  return (
    <a
      href={projectStudioHref(projectId)}
      data-studio="true"
      data-emphasis={variant === "primary" ? "primary" : undefined}
      data-testid={testId}
      title={title}
      className={cn(VARIANT_CLASS[variant], className)}
    >
      {children}
    </a>
  );
}
