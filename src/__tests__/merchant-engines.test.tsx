import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import ar from "../../messages/ar.json";
import de from "../../messages/de.json";
import en from "../../messages/en.json";
import es from "../../messages/es.json";
import fr from "../../messages/fr.json";
import itMessages from "../../messages/it.json";
import ja from "../../messages/ja.json";
import ko from "../../messages/ko.json";
import ptBR from "../../messages/pt-BR.json";
import zh from "../../messages/zh.json";
import { I18nProvider } from "@/components/i18n-provider";
import { ControlPanel } from "@/components/product/control-panel";
import { StudioControlPanel } from "@/components/studio/control-panel";
import { MERCHANT_ENGINE_OPTIONS } from "@/lib/generate/pack-engine";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const LOCALES = [
  ["zh", zh, "Vega 1.5 Pro（推荐）"],
  ["en", en, "Vega 1.5 Pro (Recommended)"],
  ["ar", ar, "Vega 1.5 Pro (موصى به)"],
  ["de", de, "Vega 1.5 Pro (Empfohlen)"],
  ["es", es, "Vega 1.5 Pro (Recomendado)"],
  ["fr", fr, "Vega 1.5 Pro (Recommandé)"],
  ["it", itMessages, "Vega 1.5 Pro (Consigliato)"],
  ["ja", ja, "Vega 1.5 Pro（推奨）"],
  ["ko", ko, "Vega 1.5 Pro (추천)"],
  ["pt-BR", ptBR, "Vega 1.5 Pro (Recomendado)"],
] as const;

const roots: Array<{ unmount: () => void }> = [];

afterEach(() => {
  while (roots.length > 0) roots.pop()?.unmount();
});

function mount(node: React.ReactNode, messages: typeof zh = zh) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(<I18nProvider locale="zh" messages={messages}>{node}</I18nProvider>);
  });
  const handle = {
    container,
    unmount() {
      act(() => root.unmount());
      container.remove();
    },
  };
  roots.push(handle);
  return handle;
}

function optionSnapshot(container: HTMLElement, label: string) {
  const select = container.querySelector(`select[aria-label="${label}"]`);
  expect(select).not.toBeNull();
  return {
    value: (select as HTMLSelectElement).value,
    options: [...(select as HTMLSelectElement).options].map((option) => ({
      value: option.value,
      label: option.text,
    })),
  };
}

describe("merchant engine labels", () => {
  it("offers exactly Vega 1.5 Pro and Vega Lite in every locale", () => {
    expect(MERCHANT_ENGINE_OPTIONS.map((option) => option.value)).toEqual(["vega", "vega-lite"]);
    expect(LOCALES).toHaveLength(10);
    for (const [, messages, vegaLabel] of LOCALES) {
      expect(messages.generate.engineVega).toBe(vegaLabel);
      expect(messages.generate.engineVegaLite).toBe("Vega Lite");
      expect(messages.generate.engineVega).not.toContain("wand-vega");
      expect(messages.generate.engineVegaLite).not.toContain("wand-vega");
      expect(messages.generate.engineVega).not.toContain("FLUX");
      expect(messages.generate.engineVegaLite).not.toContain("FLUX");
    }
  });
});

describe("merchant engine dropdowns", () => {
  it("always lists both Vega variants in the studio control panel", () => {
    const onEngineChange = vi.fn();
    const { container } = mount(
      <StudioControlPanel
        projectId={null}
        selectedImage={null}
        prompt=""
        productName=""
        engineType="vega-lite"
        targetPlatform="SHOPIFY"
        targetLanguage="zh"
        brandPresetId={null}
        isGenerating={false}
        activeStyle={null}
        onImageChange={vi.fn()}
        onPromptChange={vi.fn()}
        onProductNameChange={vi.fn()}
        onEngineChange={onEngineChange}
        onPlatformChange={vi.fn()}
        onLanguageChange={vi.fn()}
        onBrandPresetChange={vi.fn()}
        onStyleChange={vi.fn()}
        onGenerate={vi.fn()}
      />,
    );
    const engine = optionSnapshot(container, "AI 算力引擎");
    expect(engine.options).toEqual([
      { value: "vega", label: "Vega 1.5 Pro（推荐）" },
      { value: "vega-lite", label: "Vega Lite" },
    ]);
    expect(engine.value).toBe("vega-lite");
    expect(container.textContent).not.toContain("wand-vega");
    expect(container.textContent).not.toContain("FLUX");
    expect(container.textContent).not.toContain("Bria");
    expect(container.textContent).not.toContain("DALL");
    expect(container.textContent).not.toContain("GPT Image");
  });

  it("always lists both Vega variants in the product control panel", () => {
    const { container } = mount(
      <ControlPanel
        projectId="proj_1"
        currentImage={null}
        onImageChange={vi.fn()}
        mode="scene"
        onModeChange={vi.fn()}
        productName=""
        onProductNameChange={vi.fn()}
        prompt=""
        onPromptChange={vi.fn()}
        quantity={1}
        onQuantityChange={vi.fn()}
        targetPlatform=""
        onTargetPlatformChange={vi.fn()}
        recipeName=""
        onRecipeNameChange={vi.fn()}
        onSaveRecipe={vi.fn()}
        generatedPrompt=""
        onEnhancePrompt={vi.fn()}
        isEnhancing={false}
        engineType="vega"
        onEngineTypeChange={vi.fn()}
        onGenerate={vi.fn()}
        isGenerating={false}
        disabled
      />,
      en,
    );
    const engine = optionSnapshot(container, "AI Engine");
    expect(engine.options).toEqual([
      { value: "vega", label: "Vega 1.5 Pro (Recommended)" },
      { value: "vega-lite", label: "Vega Lite" },
    ]);
    expect(engine.value).toBe("vega");
    expect(container.textContent).not.toContain("wand-vega");
    expect(container.textContent).not.toContain("FLUX");
    expect(container.textContent).not.toContain("Bria");
    expect(container.textContent).not.toContain("DALL");
  });
});
