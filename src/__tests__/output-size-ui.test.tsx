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
import { StudioControlPanel } from "@/components/studio/control-panel";
import { OUTPUT_SIZE_OPTIONS } from "@/lib/generate/output-size";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const LOCALES = [
  ["zh", zh],
  ["en", en],
  ["ar", ar],
  ["de", de],
  ["es", es],
  ["fr", fr],
  ["it", itMessages],
  ["ja", ja],
  ["ko", ko],
  ["pt-BR", ptBR],
] as const;

type Messages = typeof zh;

const roots: Array<{ unmount: () => void }> = [];

afterEach(() => {
  while (roots.length > 0) roots.pop()?.unmount();
  vi.unstubAllGlobals();
});

function mount(messages: Messages) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ presets: [] }), {
    status: 200,
    headers: { "content-type": "application/json" },
  })));
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const onOutputSizeChange = vi.fn();
  act(() => {
    root.render(
      <I18nProvider locale="zh" messages={messages}>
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
          onEngineChange={vi.fn()}
          onOutputSizeChange={onOutputSizeChange}
          onPlatformChange={vi.fn()}
          onLanguageChange={vi.fn()}
          onBrandPresetChange={vi.fn()}
          onStyleChange={vi.fn()}
          onGenerate={vi.fn()}
        />
      </I18nProvider>,
    );
  });
  roots.push({
    unmount() {
      act(() => root.unmount());
      container.remove();
    },
  });
  return { container, onOutputSizeChange };
}

describe("merchant output size and platform spec tip", () => {
  it("shows pixel sizes in every locale and does not render the Shopify spec card", () => {
    expect(LOCALES).toHaveLength(10);
    for (const [, messages] of LOCALES) {
      const { container, onOutputSizeChange } = mount(messages);
      const text = container.textContent ?? "";
      const select = container.querySelector(`select[aria-label="${messages.generate.sizeLabel}"]`) as HTMLSelectElement;
      expect(select).not.toBeNull();
      expect(select.value).toBe("1024");
      const catalog = messages.generate as Record<string, string>;
      expect([...select.options].map((option) => ({ value: option.value, label: option.text }))).toEqual(
        OUTPUT_SIZE_OPTIONS.map((option) => ({
          value: option.id,
          label: catalog[`size${option.id}`],
        })),
      );
      expect(catalog.size768x1024).toBe("768 × 1024（3:4）");
      expect(catalog.size1152x2048).toBe("1152 × 2048（9:16）");
      expect(text).toContain(messages.generate.brandLabel);
      expect(text).toContain(messages.studio.sectionGenerateSettings);
      expect(text).not.toContain("1K");
      expect(text).not.toContain("2K");
      expect(text).not.toContain(messages.generate.imageSpec.replace("{name}", "Shopify"));
      expect(text).not.toContain(messages.platforms.SHOPIFY.background);
      expect(text).not.toContain(messages.platforms.SHOPIFY.notes[0]);
      expect(text).not.toContain(messages.platforms.SHOPIFY.notes[1]);
      expect(text).not.toContain(messages.studio.exportSpecsHint);
      expect(text).not.toContain("2048 × 2048 px");

      const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")?.set;
      act(() => {
        setter?.call(select, "2048");
        select.dispatchEvent(new Event("change", { bubbles: true }));
      });
      expect(onOutputSizeChange).toHaveBeenCalledWith("2048");
      act(() => {
        setter?.call(select, "768x1024");
        select.dispatchEvent(new Event("change", { bubbles: true }));
      });
      expect(onOutputSizeChange).toHaveBeenCalledWith("768x1024");
      roots.pop()?.unmount();
    }
  });
});
