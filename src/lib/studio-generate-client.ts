import { displayForGeneratedImage } from "@/lib/generated-image-display";
import { packFailureReasonLabel } from "@/lib/generate/pack-summary";

const REFUND_SUFFIX = /(?:\s+Generation credits were refunded\.)+$/gi;
/** A previous run is minutes older. This only absorbs clock skew. */
const CLOCK_SKEW_MS = 60_000;

export function stripRefundSuffix(message: string): string {
  return message.replace(REFUND_SUFFIX, "").trim();
}

function joinNotice(reason: string, clause: string): string {
  if (!clause) return reason;
  if (!reason) return clause;
  if (/[。！？]$/.test(reason)) return `${reason}${clause}`;
  return `${reason} ${clause}`;
}

/**
 * One failure sentence for the banner and the toast.
 * Refund polarity comes only from `creditsRefunded`, never from English glued
 * onto the provider reason.
 */
export function studioFailureCopy(input: {
  reason?: string | null;
  creditsRefunded?: boolean | null;
  t: (key: string) => string;
  locale?: string;
}): string {
  const stripped = stripRefundSuffix(input.reason ?? "");
  const reason = stripped
    ? packFailureReasonLabel(stripped, input.locale)
    : input.t("error.generateFailed");
  const clause = input.creditsRefunded === true
    ? input.t("error.creditsRefunded")
    : input.creditsRefunded === false
      ? input.t("error.creditsNotRefunded")
      : "";
  return joinNotice(reason, clause);
}

export interface StudioTaskSnapshot {
  id?: string;
  status?: string | null;
  errorMessage?: string | null;
  resultUrl?: string | null;
  createdAt?: string | null;
}

export interface StudioImageSnapshot {
  id?: string;
  status?: string | null;
  url?: string | null;
  s3Key?: string | null;
  promptUsed?: string | null;
  errorMessage?: string | null;
  createdAt?: string | null;
}

export interface StudioProjectSnapshot {
  status?: string | null;
  errorMessage?: string | null;
  tasks?: StudioTaskSnapshot[];
  generatedImages?: StudioImageSnapshot[];
}

export interface StudioPreview {
  id: string;
  url: string;
  promptUsed?: string;
}

export type StudioSettlement =
  | { outcome: "success"; image: StudioPreview }
  | { outcome: "failed"; reason: string | null }
  | { outcome: "pending"; taskId: string | null }
  | { outcome: "unknown" };

function inWindow(createdAt: string | null | undefined, startedAt: number): boolean {
  if (!createdAt) return false;
  const ms = Date.parse(createdAt);
  return Number.isFinite(ms) && ms >= startedAt - CLOCK_SKEW_MS;
}

export function previewFromGeneratedImage(image: StudioImageSnapshot): StudioPreview | null {
  if (image.status !== "SUCCEEDED" || !image.id) return null;
  const display = displayForGeneratedImage({
    id: image.id,
    status: image.status,
    url: image.url,
    s3Key: image.s3Key,
    createdAt: image.createdAt,
  });
  if (!display.src) return null;
  return { id: image.id, url: display.src, promptUsed: image.promptUsed || "" };
}

/**
 * Decide this click from the task and image written after it started.
 * A leftover project errorMessage does not override a succeeded image.
 * An older failure from a previous click is not this run.
 */
export function settleStudioGeneration(
  snapshot: StudioProjectSnapshot | null | undefined,
  startedAt: number,
): StudioSettlement {
  if (!snapshot) return { outcome: "unknown" };
  const images = snapshot.generatedImages ?? [];
  const tasks = snapshot.tasks ?? [];
  const recentImages = images.filter((image) => inWindow(image.createdAt, startedAt));
  const recentTasks = tasks.filter((task) => inWindow(task.createdAt, startedAt));

  for (const image of recentImages) {
    const preview = previewFromGeneratedImage(image);
    if (preview) return { outcome: "success", image: preview };
  }

  const succeededTask = recentTasks.find((task) => task.status === "SUCCEEDED" && task.resultUrl);
  if (succeededTask?.resultUrl) {
    return {
      outcome: "success",
      image: { id: succeededTask.id || "task", url: succeededTask.resultUrl, promptUsed: "" },
    };
  }

  const inflight = recentTasks.find((task) => task.status === "PENDING" || task.status === "PROCESSING");
  if (snapshot.status === "GENERATING" || inflight) {
    return { outcome: "pending", taskId: inflight?.id ?? null };
  }

  const failedTask = recentTasks.find((task) => task.status === "FAILED");
  if (failedTask) {
    return { outcome: "failed", reason: failedTask.errorMessage ?? snapshot.errorMessage ?? null };
  }

  return { outcome: "unknown" };
}

export function presentStudioSettlement(input: {
  settled: StudioSettlement;
  response?: { message?: string | null; error?: string | null; creditsRefunded?: boolean | null } | null;
  t: (key: string) => string;
  locale?: string;
}): { banner: string; toast: string; image?: StudioPreview } {
  if (input.settled.outcome === "success") {
    return { banner: "", toast: input.t("generate.success"), image: input.settled.image };
  }
  if (input.settled.outcome === "pending") {
    const copy = input.t("error.generateUnchecked");
    return { banner: copy, toast: copy };
  }
  const response = input.response;
  const hasResponse = Boolean(response && (response.error || response.message));
  if (input.settled.outcome === "failed" || hasResponse) {
    const reason = response?.message || response?.error || (input.settled.outcome === "failed" ? input.settled.reason : "");
    const creditsRefunded = typeof response?.creditsRefunded === "boolean" ? response.creditsRefunded : null;
    const copy = studioFailureCopy({
      reason,
      creditsRefunded,
      t: input.t,
      locale: input.locale,
    });
    return { banner: copy, toast: copy };
  }
  const copy = input.t("error.generateUnchecked");
  return { banner: copy, toast: copy };
}

/**
 * After the generate POST drops or comes back looking like a failure, read the
 * project. This never starts another generation.
 * `untilDeadline` keeps reading when the connection died before any JSON.
 * A definite error body stops once the project is sitting on an older result.
 */
export async function recoverStudioGeneration(options: {
  startedAt: number;
  fetchProject: () => Promise<StudioProjectSnapshot | null>;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
  intervalMs?: number;
  timeoutMs?: number;
  untilDeadline?: boolean;
  resubmit?: () => Promise<unknown>;
}): Promise<StudioSettlement> {
  const sleep = options.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const now = options.now ?? Date.now;
  const intervalMs = options.intervalMs ?? 3_000;
  const timeoutMs = options.timeoutMs ?? 180_000;
  const deadline = now() + timeoutMs;
  let idleTerminal = 0;
  let last: StudioSettlement = { outcome: "unknown" };

  for (let step = 0; step < 80; step += 1) {
    if (step > 0 && now() > deadline) break;
    let snapshot: StudioProjectSnapshot | null = null;
    try {
      snapshot = await options.fetchProject();
    } catch {
      snapshot = null;
    }
    const settled = settleStudioGeneration(snapshot, options.startedAt);
    last = settled;
    if (settled.outcome === "success" || settled.outcome === "failed") return settled;
    if (settled.outcome === "pending" && settled.taskId) return settled;
    if (settled.outcome === "pending") idleTerminal = 0;
    else {
      idleTerminal += 1;
      const terminal = Boolean(snapshot?.status && snapshot.status !== "GENERATING");
      if (terminal && idleTerminal >= 3 && !options.untilDeadline) return { outcome: "unknown" };
    }
    if (now() >= deadline) break;
    await sleep(intervalMs);
  }

  return last.outcome === "pending" ? last : { outcome: "unknown" };
}
