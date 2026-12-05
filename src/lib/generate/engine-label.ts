export interface ShotEngineRow {
  aiProvider?: string | null;
  modelVersion?: string | null;
}

const RAW_VEGA_MODEL_ID = /wand-vega/i;

/**
 * The stored shot record follows the engine that actually ran.
 * Its label may be a model id. Merchant dropdowns must not display that id.
 */
export function workbenchEngineFromShots(shots: readonly ShotEngineRow[]): {
  engine: "vega" | "flux";
  label: string;
} {
  const vega = shots.find((shot) => shot.aiProvider === "vega");
  if (!vega) return { engine: "flux", label: "" };
  const model = vega.modelVersion?.trim() || "Vega";
  return { engine: "vega", label: model };
}

/** Readable dropdown text. A raw Vega model id is replaced with the product name. */
export function workbenchEngineOptionLabel(input: {
  engine: string;
  vegaLabel?: string | null;
  fluxLabel?: string;
}): string {
  const provided = input.vegaLabel?.trim() || "";
  const readable = provided && !RAW_VEGA_MODEL_ID.test(provided);
  if (input.engine === "vega-lite") return readable ? provided : "Vega Lite";
  if (input.engine === "vega") return readable ? provided : "Vega 1.5 Pro";
  return input.fluxLabel ?? "";
}
