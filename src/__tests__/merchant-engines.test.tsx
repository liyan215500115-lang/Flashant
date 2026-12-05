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

function studioPanel(engineType: string, outputSize: string, onEngineChange = vi.fn()) {
  return (
    <StudioControlPanel
      projectId={null}
      selectedImage={null}
      prompt=""
      productName=""
      engineType={engineType}
      outputSize={outputSize}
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
    />
  );
}

function openEngineMenu(container: HTMLElement) {
  const trigger = container.querySelector("[data-testid='engine-select']");
  if (!(trigger instanceof HTMLButtonElement)) throw new Error("engine select not found");
  act(() => {
    trigger.click();
  });
  return trigger;
}

function engineRows(container: HTMLElement) {
  return [...container.querySelectorAll("[data-testid='engine-option']")].map((option) => ({
    value: option.getAttribute("data-engine"),
    credits: option.getAttribute("data-credits"),
    label: option.querySelector("span.min-w-0")?.textContent,
    selected: option.getAttribute("aria-selected"),
    creditIcon: option.querySelector("svg.lucide-zap") !== null,
  }));
}

describe("merchant engine dropdowns", () => {
  it("prices each studio engine option for the selected size and keeps that menu as the only engine control", () => {
    const onEngineChange = vi.fn();
    const small = mount(studioPanel("vega-lite", "1024", onEngineChange));
    const trigger = openEngineMenu(small.container);
    expect(trigger.dataset.value).toBe("vega-lite");
    expect(small.container.querySelectorAll("select[aria-label='AI 算力引擎']")).toHaveLength(0);
    expect(engineRows(small.container)).toEqual([
      { value: "vega", credits: "3", label: "Vega 1.5 Pro（推荐）", selected: "false", creditIcon: true },
      { value: "vega-lite", credits: "1", label: "Vega Lite", selected: "true", creditIcon: true },
    ]);
    const selected = small.container.querySelector("[data-engine='vega-lite']");
    expect(selected?.className).toContain("bg-brand-600");
    expect(selected?.querySelector("svg.lucide-check")).not.toBeNull();
    expect(small.container.textContent).not.toContain("wand-vega");
    expect(small.container.textContent).not.toContain("FLUX");
    expect(small.container.textContent).not.toContain("Bria");
    expect(small.container.textContent).not.toContain("DALL");
    expect(small.container.textContent).not.toContain("GPT Image");

    const pro = small.container.querySelector("[data-engine='vega']");
    if (!(pro instanceof HTMLButtonElement)) throw new Error("vega option not found");
    act(() => {
      pro.click();
    });
    expect(onEngineChange).toHaveBeenCalledWith("vega");

    const large = mount(studioPanel("vega", "2048"));
    openEngineMenu(large.container);
    expect(engineRows(large.container)).toEqual([
      { value: "vega", credits: "6", label: "Vega 1.5 Pro（推荐）", selected: "true", creditIcon: true },
      { value: "vega-lite", credits: "1", label: "Vega Lite", selected: "false", creditIcon: true },
    ]);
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
