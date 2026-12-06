import { HOBBY_MAX_DURATION_SECONDS, PACK_BUDGET_MS, PACK_CLOSE_MARGIN_MS } from "@/lib/generate/pack-timing";

/**
 * Vega hero images share the pack close-out clock.
 * Polling stops at 270s from the start of the request so a refund and the
 * project write still fit before the Hobby function is killed at 300s.
 * Pack shot polling is unchanged.
 */
export const HERO_WAIT_BUDGET_MS = PACK_BUDGET_MS;

/** Same gap the pack uses between prediction reads. */
export const HERO_POLL_INTERVAL_MS = 2_000;

/** Stored when the budget ends and the provider is still processing. */
export const HERO_TIMEOUT_REASON = "prediction_timeout";

/**
 * Stored when the provider has already finished and no image URL can be read.
 * Not used for a prediction that is still processing.
 */
export const HERO_NO_OUTPUT_REASON = "No output from provider";

const NO_OUTPUT_ERROR = /^(?:no_output|no outputs? from (?:provider|replicate))$/i;

/**
 * Vega 1.5 Pro (`vega`) and Vega Lite (`vega-lite`) share this wait.
 * Lite must not stay on the short ~30 poll hero window.
 * Other single-image engines keep that short poll.
 */
export function usesLongHeroWait(engine: string): boolean {
  const name = engine.trim();
  return name === "vega" || name === "vega-lite";
}

/** Absolute time after which a hero poll must stop. */
export function heroWaitDeadline(requestStartedAt: number): number {
  return requestStartedAt + HERO_WAIT_BUDGET_MS;
}

/**
 * The wait plus the pack close margin is the function limit, and the wait
 * itself ends before that limit.
 */
export function heroWaitFitsFunctionLimit(maxDurationSeconds = HOBBY_MAX_DURATION_SECONDS): boolean {
  return HERO_WAIT_BUDGET_MS + PACK_CLOSE_MARGIN_MS === maxDurationSeconds * 1000
    && HERO_WAIT_BUDGET_MS < maxDurationSeconds * 1000;
}

export interface HeroPollSnapshot {
  status: string;
  outputs?: ReadonlyArray<{ url?: string | null }> | null;
  error?: string | null;
}

/**
 * An image URL is stored even if the provider has not flipped the status yet.
 * A succeeded payload keeps its first output, including the previous empty-url case.
 */
export function heroStoredOutput<T extends { url?: string | null }>(
  result: { status: string; outputs?: readonly T[] | null },
  longWait: boolean,
): T | undefined {
  const outputs = result.outputs ?? [];
  if (result.status === "succeeded" && outputs[0]) return outputs[0];
  if (!longWait) return undefined;
  return outputs.find((item) => typeof item.url === "string" && item.url.length > 0);
}

/**
 * Still processing when the budget ends is a timeout.
 * A finished prediction with nothing to extract is "no output".
 * Any other provider error is kept so it is not relabeled as a missing image.
 */
export function heroMissReason(result: HeroPollSnapshot): string {
  if (result.status === "processing") return HERO_TIMEOUT_REASON;
  const error = typeof result.error === "string" ? result.error.trim() : "";
  if (!error || NO_OUTPUT_ERROR.test(error)) return HERO_NO_OUTPUT_REASON;
  return error.slice(0, 500);
}

/**
 * Read until the provider leaves `processing` or `deadlineMs` is reached.
 * Sleeps never run past the deadline, so one in-flight read is the only
 * overrun. Vega's read aborts at 15s, inside the 30s close margin.
 */
export async function pollHeroPrediction<T extends { status: string }>(
  read: () => Promise<T>,
  deadlineMs: number,
  options?: {
    intervalMs?: number;
    now?: () => number;
    sleep?: (ms: number) => Promise<void>;
    /** Stop early when an image is already present, before the status flips. */
    settled?: (result: T) => boolean;
  },
): Promise<T> {
  const intervalMs = options?.intervalMs ?? HERO_POLL_INTERVAL_MS;
  const now = options?.now ?? Date.now;
  const sleep = options?.sleep ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const settled = options?.settled ?? (() => false);
  let result = await read();
  while (result.status === "processing" && !settled(result) && now() < deadlineMs) {
    const remaining = deadlineMs - now();
    if (remaining <= 0) break;
    await sleep(Math.min(intervalMs, remaining));
    result = await read();
  }
  return result;
}
