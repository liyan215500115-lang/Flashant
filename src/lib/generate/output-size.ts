/**
 * Merchant output size. The studio shows pixel labels only.
 * Callers may still pass 1024 / 2048, or the internal tier names 1k / 2k.
 * Anything else, including 4k, stays on the 1024 default.
 */
export const OUTPUT_EDGE_1024 = 1024;
export const OUTPUT_EDGE_2048 = 2048;

export type OutputEdge = typeof OUTPUT_EDGE_1024 | typeof OUTPUT_EDGE_2048;

export const DEFAULT_OUTPUT_EDGE: OutputEdge = OUTPUT_EDGE_1024;

/**
 * Vertical selling-points frames have come back from production at 1024×2886.
 * That aspect is kept. The long edge is then fitted to the selected tier so a
 * 1024 selection cannot request a 2886 edge.
 */
export const SELLING_POINTS_FRAME = { width: 1024, height: 2886 } as const;

const SQUARE_FRAME = { width: OUTPUT_EDGE_1024, height: OUTPUT_EDGE_1024 } as const;

export function parseOutputEdge(value: unknown): OutputEdge {
  if (value === OUTPUT_EDGE_2048 || value === "2048") return OUTPUT_EDGE_2048;
  if (typeof value === "string" && value.trim().toLowerCase() === "2k") return OUTPUT_EDGE_2048;
  return DEFAULT_OUTPUT_EDGE;
}

function positive(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 1;
}

/**
 * Scale a frame so its long edge is the selected tier and neither edge exceeds it.
 * Aspect is preserved aside from integer rounding.
 */
export function fitOutputSize(
  edge: OutputEdge,
  width: number,
  height: number,
): { width: number; height: number } {
  const cap = edge === OUTPUT_EDGE_2048 ? OUTPUT_EDGE_2048 : OUTPUT_EDGE_1024;
  const w = positive(width);
  const h = positive(height);
  const scale = cap / Math.max(w, h);
  let outW = Math.min(cap, Math.max(1, Math.round(w * scale)));
  let outH = Math.min(cap, Math.max(1, Math.round(h * scale)));
  if (Math.max(outW, outH) < cap) {
    if (w >= h) {
      outW = cap;
      outH = Math.min(cap, Math.max(1, Math.round((h * cap) / w)));
    } else {
      outH = cap;
      outW = Math.min(cap, Math.max(1, Math.round((w * cap) / h)));
    }
  }
  return { width: outW, height: outH };
}

/** Square, except vertical selling-points, which keep the production frame. */
export function nativeOutputFrame(detailKey?: string | null): { width: number; height: number } {
  if (detailKey === "selling_points") return SELLING_POINTS_FRAME;
  return SQUARE_FRAME;
}

export function resolveOutputSize(
  edge: unknown,
  detailKey?: string | null,
): { width: number; height: number; edge: OutputEdge } {
  const selected = parseOutputEdge(edge);
  const frame = nativeOutputFrame(detailKey);
  return { ...fitOutputSize(selected, frame.width, frame.height), edge: selected };
}
