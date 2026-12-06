/**
 * Studio output sizes. Every shot, including selling_points, uses the frame
 * the merchant picked. A bare 1024 or 2048 (or the tier names 1k / 2k) is 1:1
 * at that long-side tier. Anything else, including 4k, stays on 1024×1024.
 *
 * TokenHub's preset table does not list the non-square pixels below. Its 3:4,
 * 4:3, and 9:16 presets all put the long side above the matching tier
 * (1K 3:4 is 1080×1440, 2K 9:16 is 1440×2560). The generations `size` field
 * is an explicit `${width}x${height}`, and this app already requests
 * non-preset frames, so these options keep the exact ratio with the long
 * side on the selected tier instead of stepping up to a larger preset.
 */
export const OUTPUT_EDGE_1024 = 1024;
export const OUTPUT_EDGE_2048 = 2048;

export type OutputEdge = typeof OUTPUT_EDGE_1024 | typeof OUTPUT_EDGE_2048;

export const DEFAULT_OUTPUT_EDGE: OutputEdge = OUTPUT_EDGE_1024;

export interface OutputSizeOption {
  /** Value stored by the studio select and sent as `outputSize`. */
  id: string;
  width: number;
  height: number;
  edge: OutputEdge;
  ratio: "1:1" | "3:4" | "4:3" | "9:16";
}

export const OUTPUT_SIZE_OPTIONS: readonly OutputSizeOption[] = [
  { id: "1024", width: 1024, height: 1024, edge: OUTPUT_EDGE_1024, ratio: "1:1" },
  { id: "768x1024", width: 768, height: 1024, edge: OUTPUT_EDGE_1024, ratio: "3:4" },
  { id: "1024x768", width: 1024, height: 768, edge: OUTPUT_EDGE_1024, ratio: "4:3" },
  { id: "576x1024", width: 576, height: 1024, edge: OUTPUT_EDGE_1024, ratio: "9:16" },
  { id: "2048", width: 2048, height: 2048, edge: OUTPUT_EDGE_2048, ratio: "1:1" },
  { id: "1536x2048", width: 1536, height: 2048, edge: OUTPUT_EDGE_2048, ratio: "3:4" },
  { id: "2048x1536", width: 2048, height: 1536, edge: OUTPUT_EDGE_2048, ratio: "4:3" },
  { id: "1152x2048", width: 1152, height: 2048, edge: OUTPUT_EDGE_2048, ratio: "9:16" },
] as const;

const OPTION_BY_TOKEN = new Map<string, OutputSizeOption>();
for (const option of OUTPUT_SIZE_OPTIONS) {
  OPTION_BY_TOKEN.set(option.id, option);
  OPTION_BY_TOKEN.set(`${option.width}x${option.height}`, option);
}

const SQUARE_1024: OutputSizeOption = OUTPUT_SIZE_OPTIONS[0];
const SQUARE_2048: OutputSizeOption = OUTPUT_SIZE_OPTIONS[4];

function sizeToken(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) return String(Math.trunc(value));
  if (typeof value !== "string") return "";
  return value.trim().toLowerCase().replace(/\s+/g, "").replace(/×/g, "x");
}

/**
 * Pixel frame for a request. `detailKey` is ignored: selling_points uses the
 * same frame as every other shot.
 */
export function resolveOutputSize(
  value: unknown,
  _detailKey?: string | null,
): { width: number; height: number; edge: OutputEdge } {
  const token = sizeToken(value);
  if (token === "2k") return { width: SQUARE_2048.width, height: SQUARE_2048.height, edge: SQUARE_2048.edge };
  const option = OPTION_BY_TOKEN.get(token);
  if (option) return { width: option.width, height: option.height, edge: option.edge };
  return { width: SQUARE_1024.width, height: SQUARE_1024.height, edge: SQUARE_1024.edge };
}

/** Long-side tier used for credits. Non-square presets bill on that tier. */
export function parseOutputEdge(value: unknown): OutputEdge {
  return resolveOutputSize(value).edge;
}
