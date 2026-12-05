import { describe, expect, it } from "vitest";
import { workbenchEngineFromShots, workbenchEngineOptionLabel } from "@/lib/generate/engine-label";

const FLUX = "FLUX.2 Pro（推荐）";

describe("workbench engine label", () => {
  it("keeps the called model id on the shot record and does not show it as the option", () => {
    const selection = workbenchEngineFromShots([
      { aiProvider: "vega", modelVersion: "wand-vega-image-1.5-pro" },
      { aiProvider: "vega", modelVersion: "wand-vega-image-1.5-pro" },
    ]);
    expect(selection).toEqual({ engine: "vega", label: "wand-vega-image-1.5-pro" });
    const shown = workbenchEngineOptionLabel({
      engine: selection.engine,
      vegaLabel: selection.label,
      fluxLabel: FLUX,
    });
    expect(shown).toBe("Vega 1.5 Pro");
    expect(shown).not.toContain("wand-vega");
    expect(shown).not.toContain("FLUX");
    expect(workbenchEngineOptionLabel({
      engine: "vega",
      vegaLabel: "Vega 1.5 Pro（推荐）",
      fluxLabel: FLUX,
    })).toBe("Vega 1.5 Pro（推荐）");
    expect(workbenchEngineOptionLabel({
      engine: "vega-lite",
      vegaLabel: "wand-vega-image-lite",
      fluxLabel: FLUX,
    })).toBe("Vega Lite");
  });

  it("keeps the flux label when the shot did not use Vega", () => {
    const selection = workbenchEngineFromShots([
      { aiProvider: "flux", modelVersion: "black-forest-labs/flux-2-pro" },
    ]);
    expect(selection.engine).toBe("flux");
    expect(workbenchEngineOptionLabel({
      engine: "flux",
      vegaLabel: selection.label,
      fluxLabel: FLUX,
    })).toBe(FLUX);
  });
});
