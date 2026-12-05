/**
 * What the status endpoint reports before a shot runs.
 * The model id is a public model name, never an API key or base URL.
 * Image generation does not follow a non-Vega result from this helper.
 */
export function packWorkbenchEngine(input: {
  vegaConfigured: boolean;
  providerModel?: string | null;
  configuredModel?: string | null;
}): { engine: "vega" | "flux"; label: string } {
  if (!input.vegaConfigured) return { engine: "flux", label: "" };
  const fromProvider = input.providerModel?.trim() || "";
  const fromConfig = input.configuredModel?.trim() || "";
  return { engine: "vega", label: fromProvider || fromConfig || "wand-vega-image-1.5-pro" };
}

/** Always-visible merchant engines. Single images and pack shots both use Vega 1.5 Pro (`vega`) or Vega Lite (`vega-lite`). */
export const MERCHANT_ENGINE_OPTIONS = [
  { value: "vega", labelKey: "generate.engineVega" },
  { value: "vega-lite", labelKey: "generate.engineVegaLite" },
] as const;

export type MerchantEngineId = (typeof MERCHANT_ENGINE_OPTIONS)[number]["value"];

/**
 * Engine sent for a single image, for 一键闪象, and for a pack.
 * Vega Lite is used only when that option is selected.
 * Any other value, including a retired engine, stays on Vega 1.5 Pro.
 */
export function singleImageEngineType(input: {
  selectedEngine: string;
  packEngineAutoSelected?: boolean;
  userChoseEngine?: boolean;
}): MerchantEngineId {
  return input.selectedEngine.trim() === "vega-lite" ? "vega-lite" : "vega";
}

/** Pack shots honor the same two merchant engines. Anything else stays on Vega 1.5 Pro. */
export function packEngineType(selectedEngine: unknown): MerchantEngineId {
  const value = typeof selectedEngine === "string" ? selectedEngine : "";
  return singleImageEngineType({ selectedEngine: value });
}

/** Shown when the selected Vega variant is not registered. Does not name another engine. */
export function vegaVariantUnavailableMessage(engine: string): string | null {
  if (engine === "vega") {
    return "Vega 1.5 Pro is not available right now. Image generation did not switch to another engine.";
  }
  if (engine === "vega-lite") {
    return "Vega Lite is not available right now. Image generation did not switch to another engine.";
  }
  return null;
}
