import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
import { STYLE_PROMPTS } from "@/lib/ai/style-prompts";
import { styleSelectionPatch } from "@/lib/studio/style-selection";
import { templateForStyleKey } from "@/lib/studio/style-template";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const natural = STYLE_PROMPTS.find((style) => style.key === "natural")!;
const marble = STYLE_PROMPTS.find((style) => style.key === "marble")!;

interface ProductImage {
  id: string;
  originalUrl: string;
  fileName: string;
  mimeType: string;
}

const imageA: ProductImage = {
  id: "img_a",
  originalUrl: "https://cdn.example/mug.jpg",
  fileName: "mug.jpg",
  mimeType: "image/jpeg",
};
const imageB: ProductImage = {
  id: "img_b",
  originalUrl: "https://cdn.example/bottle.jpg",
  fileName: "bottle.jpg",
  mimeType: "image/jpeg",
};

type EnhanceHandler = (url: string, init?: RequestInit) => Promise<Response>;

let enhanceHandler: EnhanceHandler;
const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  if (url.includes("/api/brand-presets")) {
    return new Response(JSON.stringify({ presets: [] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }
  return enhanceHandler(url, init);
});

function enhanceCalls() {
  return fetchMock.mock.calls.filter((call) => String(call[0]).includes("/api/prompts/enhance"));
}

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

const roots: Array<{ root: Root; container: HTMLDivElement }> = [];

function mountStudio(options?: {
  locale?: string;
  messages?: typeof zh;
  prompt?: string;
  activeStyle?: string | null;
  image?: ProductImage | null;
}) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  const state = {
    prompt: options?.prompt ?? "",
    activeStyle: options?.activeStyle ?? null,
    image: options?.image ?? null,
  };
  const onGenerate = vi.fn();
  const locale = options?.locale ?? "zh";
  const messages = options?.messages ?? zh;

  function draw() {
    root.render(
      <I18nProvider locale={locale} messages={messages}>
        <StudioControlPanel
          projectId="proj_1"
          selectedImage={state.image}
          prompt={state.prompt}
          productName="ceramic mug"
          engineType="vega"
          targetPlatform="SHOPIFY"
          targetLanguage={locale}
          brandPresetId={null}
          isGenerating={false}
          activeStyle={state.activeStyle}
          onImageChange={(image) => {
            state.image = image;
            draw();
          }}
          onPromptChange={(next) => {
            state.prompt = next;
            draw();
          }}
          onProductNameChange={vi.fn()}
          onEngineChange={vi.fn()}
          onPlatformChange={vi.fn()}
          onLanguageChange={vi.fn()}
          onBrandPresetChange={vi.fn()}
          onStyleChange={(key, nextPrompt) => {
            const next = styleSelectionPatch(state.prompt, key, nextPrompt);
            state.activeStyle = next.activeStyle;
            if (key) state.prompt = next.prompt;
            draw();
          }}
          onGenerate={onGenerate}
        />
      </I18nProvider>,
    );
  }

  act(() => {
    draw();
  });
  roots.push({ root, container });
  return {
    container,
    onGenerate,
    state,
    draw,
    setImage(image: ProductImage | null) {
      state.image = image;
      draw();
    },
  };
}

function styleButton(container: HTMLElement, key: string) {
  const button = container.querySelector(`button[data-style="${key}"]`);
  if (!(button instanceof HTMLButtonElement)) throw new Error(`missing style ${key}`);
  return button;
}

function promptBox(container: HTMLElement) {
  const box = container.querySelector("textarea");
  if (!(box instanceof HTMLTextAreaElement)) throw new Error("missing prompt");
  return box;
}

function generateButton(container: HTMLElement) {
  const button = [...container.querySelectorAll("button")].find((item) => item.textContent?.includes("一键闪象") || item.textContent?.includes("Generate"));
  if (!(button instanceof HTMLButtonElement)) throw new Error("missing generate");
  return button;
}

beforeEach(() => {
  enhanceHandler = async () => jsonResponse({ enhanced: "", source: "template" });
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  while (roots.length > 0) {
    const mounted = roots.pop();
    act(() => mounted?.root.unmount());
    mounted?.container.remove();
  }
  vi.unstubAllGlobals();
});

describe("prompt field copy", () => {
  it("renames the prompt label in every locale, including Arabic", () => {
    const files = [
      ["zh", zh, "提示词", "可写场景、光线和构图；也可点下方让 AI 按这件商品来写。"],
      ["en", en, "Prompt", "Describe the scene, lighting, and composition, or use AI below to write it from this product."],
      ["de", de, "Prompt", "Szene, Licht und Komposition"],
      ["es", es, "Prompt", "Describe la escena"],
      ["fr", fr, "Prompt", "Décrivez la scène"],
      ["it", itMessages, "Prompt", "Descrivi scena"],
      ["pt-BR", ptBR, "Prompt", "Descreva a cena"],
      ["ja", ja, "プロンプト", "シーン・光・構図"],
      ["ko", ko, "프롬프트", "장면, 조명, 구도"],
      ["ar", ar, "التوجيه", "صف المشهد والإضاءة والتكوين"],
    ] as const;
    expect(files).toHaveLength(10);
    for (const [, messages, label, placeholderStart] of files) {
      expect(messages.generate.promptLabel).toBe(label);
      expect(messages.generate.sellingPointsLabel).toBe(label);
      expect(messages.generate.sellingPointsPlaceholder.startsWith(placeholderStart)).toBe(true);
      expect(messages.generate.sellingPointsLabel).not.toMatch(/Selling Points|商品卖点/);
      expect(messages.generate.sellingPointsPlaceholder).not.toMatch(/Selling Points|商品卖点|selling points/i);
    }
  });
});

describe("studio style pick", () => {
  it("shows the angles chip as one viewing angle, not a multi-view grid", () => {
    const zhView = mountStudio();
    const zhButton = styleButton(zhView.container, "angles");
    const zhIcon = zhButton.querySelector("svg");
    expect(zhIcon?.getAttribute("class")).toMatch(/lucide-rotate-3d/);
    expect(zhIcon?.getAttribute("class")).not.toMatch(/grid/i);
    expect(zhButton.textContent).toBe("多角度");
    expect(`${zhButton.textContent} ${zhButton.getAttribute("title") ?? ""} ${zhButton.getAttribute("aria-label") ?? ""}`).not.toMatch(/五视图|宫格|多视图/);

    const enView = mountStudio({ locale: "en", messages: en });
    const enButton = styleButton(enView.container, "angles");
    expect(enButton.querySelector("svg")?.getAttribute("class")).toMatch(/lucide-rotate-3d/);
    expect(enButton.textContent).toBe("Angles");
    expect(`${enButton.textContent} ${enButton.getAttribute("title") ?? ""} ${enButton.getAttribute("aria-label") ?? ""}`).not.toMatch(/five view|grid|multi-view/i);
  });

  it("keeps the current prompt when a style is cleared", () => {
    expect(styleSelectionPatch("already written", "", "")).toEqual({
      activeStyle: null,
      prompt: "already written",
    });
    expect(styleSelectionPatch("old", "natural", natural.promptFluxZh).prompt).toBe(natural.promptFluxZh);
  });

  it("fills the short template and does not call enhance when there is no image", () => {
    const view = mountStudio();
    act(() => styleButton(view.container, "natural").click());
    expect(view.state.activeStyle).toBe("natural");
    expect(view.state.prompt).toBe(natural.promptFluxZh);
    expect(promptBox(view.container).value).toBe(natural.promptFluxZh);
    expect(enhanceCalls()).toHaveLength(0);
    expect(view.container.textContent).toContain("AI 智能写提示词");
    expect(styleButton(view.container, "natural").querySelector("button, svg")).not.toBeNull();
    const ai = [...view.container.querySelectorAll("button")].find((button) => button.textContent?.includes("AI 智能写提示词"));
    expect(ai).toBeInstanceOf(HTMLButtonElement);
    expect((ai as HTMLButtonElement).disabled).toBe(true);
  });

  it("fills the English short template for a non-Chinese locale", () => {
    const view = mountStudio({ locale: "en", messages: en });
    act(() => styleButton(view.container, "natural").click());
    expect(view.state.prompt).toBe(natural.promptFlux);
    expect(enhanceCalls()).toHaveLength(0);
  });

  it("calls enhance for the product image and disables generate until it finishes", async () => {
    let resolveEnhance: (response: Response) => void = () => {};
    enhanceHandler = () => new Promise((resolve) => {
      resolveEnhance = resolve;
    });
    const view = mountStudio({ image: imageA, prompt: "old text" });
    await act(async () => {
      styleButton(view.container, "marble").click();
    });
    expect(view.state.activeStyle).toBe("marble");
    expect(view.state.prompt).toBe(marble.promptFluxZh);
    expect(view.container.textContent).toContain("正在分析产品并生成提示词");
    expect(generateButton(view.container).disabled).toBe(true);
    generateButton(view.container).click();
    expect(view.onGenerate).not.toHaveBeenCalled();
    expect(enhanceCalls()).toHaveLength(1);
    const body = JSON.parse(String(enhanceCalls()[0][1]?.body));
    expect(body).toMatchObject({
      imageUrl: imageA.originalUrl,
      productImageId: imageA.id,
      styleName: "marble",
      targetLanguage: "zh",
      productName: "ceramic mug",
    });
    expect(body.sellingPoints).toBeUndefined();

    await act(async () => {
      resolveEnhance(jsonResponse({
        enhanced: "这只陶瓷杯的奢华台面提示词，针对这一件商品。",
        source: "model",
      }));
    });
    expect(promptBox(view.container).value).toContain("这只陶瓷杯");
    expect(view.container.textContent).toContain("重新智能生成");
    expect(generateButton(view.container).disabled).toBe(false);
  });

  it("keeps only the last style when two enhances are in flight", async () => {
    const pending: Array<{ body: { styleName: string }; resolve: (response: Response) => void }> = [];
    enhanceHandler = async (_url, init) => new Promise((resolve) => {
      pending.push({ body: JSON.parse(String(init?.body)), resolve });
    });
    const view = mountStudio({ image: imageA });
    await act(async () => {
      styleButton(view.container, "natural").click();
    });
    await act(async () => {
      styleButton(view.container, "marble").click();
    });
    expect(pending.map((item) => item.body.styleName)).toEqual(["natural", "marble"]);
    expect(view.state.activeStyle).toBe("marble");

    await act(async () => {
      pending[1].resolve(jsonResponse({
        enhanced: "MARBLE-FOR-THIS-MUG only",
        source: "model",
      }));
    });
    await act(async () => {
      pending[0].resolve(jsonResponse({
        enhanced: "NATURAL-STALE-RESPONSE",
        source: "model",
      }));
    });
    expect(promptBox(view.container).value).toBe("MARBLE-FOR-THIS-MUG only");
    expect(promptBox(view.container).value).not.toContain("NATURAL-STALE");
    expect(styleButton(view.container, "marble").className).toContain("border-brand-500");
    expect(styleButton(view.container, "natural").className).not.toContain("border-brand-500");
  });

  it("uses the style template when enhance is not a model write", async () => {
    enhanceHandler = async () => jsonResponse({
      enhanced: "ceramic mug. curated aspirational interior, Kinfolk/Cereal, 8K, photorealistic, professional product photography.",
      source: "template",
    });
    const view = mountStudio({ image: imageA });
    await act(async () => {
      styleButton(view.container, "infographic").click();
    });
    const template = templateForStyleKey("infographic", "zh", "vega");
    expect(promptBox(view.container).value).toBe(template);
    expect(promptBox(view.container).value).not.toContain("Kinfolk");
    expect(view.container.textContent).not.toContain("重新智能生成");
    expect(view.container.textContent).toContain("AI 智能写提示词");
  });

  it("regenerates from the current box and the current style", async () => {
    enhanceHandler = async () => jsonResponse({
      enhanced: "rewritten from the edited notes and this mug",
      source: "model",
    });
    const view = mountStudio({
      image: imageA,
      activeStyle: "natural",
      prompt: "用户改过的光线",
    });
    const ai = [...view.container.querySelectorAll("button")].find((button) => button.textContent?.includes("AI 智能写提示词"));
    expect(ai).toBeInstanceOf(HTMLButtonElement);
    await act(async () => {
      (ai as HTMLButtonElement).click();
    });
    expect(enhanceCalls()).toHaveLength(1);
    expect(JSON.parse(String(enhanceCalls()[0][1]?.body))).toMatchObject({
      styleName: "natural",
      sellingPoints: "用户改过的光线",
      imageUrl: imageA.originalUrl,
    });
    expect(promptBox(view.container).value).toBe("rewritten from the edited notes and this mug");
  });

  it("enhances once after upload when the box is still the selected template", async () => {
    enhanceHandler = async () => jsonResponse({
      enhanced: "户外黄金光下的这只杯子，不是通用木桌套话。",
      source: "model",
    });
    const view = mountStudio({
      activeStyle: "natural",
      prompt: natural.promptFluxZh,
    });
    expect(enhanceCalls()).toHaveLength(0);
    await act(async () => {
      view.setImage(imageA);
    });
    expect(enhanceCalls()).toHaveLength(1);
    expect(JSON.parse(String(enhanceCalls()[0][1]?.body)).styleName).toBe("natural");
    expect(promptBox(view.container).value).toContain("这只杯子");
  });

  it("does not enhance after upload when the merchant already edited the template", async () => {
    const view = mountStudio({
      activeStyle: "natural",
      prompt: "我自己写的构图",
    });
    await act(async () => {
      view.setImage(imageA);
    });
    expect(enhanceCalls()).toHaveLength(0);
    expect(promptBox(view.container).value).toBe("我自己写的构图");
  });

  it("does not auto-enhance a restored image, and a later image does", async () => {
    let product = "first";
    enhanceHandler = async () => jsonResponse({
      enhanced: `prompt for ${product}`,
      source: "model",
    });
    const view = mountStudio({
      image: imageA,
      activeStyle: "natural",
      prompt: natural.promptFluxZh,
    });
    expect(enhanceCalls()).toHaveLength(0);
    product = "second bottle";
    await act(async () => {
      view.setImage(imageB);
    });
    expect(enhanceCalls()).toHaveLength(1);
    expect(promptBox(view.container).value).toContain("second bottle");
  });

  it("clears only the style and leaves enhanced text in the box", async () => {
    enhanceHandler = async () => jsonResponse({
      enhanced: "已经按商品写好的提示词",
      source: "model",
    });
    const view = mountStudio({ image: imageA });
    await act(async () => {
      styleButton(view.container, "natural").click();
    });
    expect(promptBox(view.container).value).toBe("已经按商品写好的提示词");
    act(() => styleButton(view.container, "natural").click());
    expect(view.state.activeStyle).toBeNull();
    expect(promptBox(view.container).value).toBe("已经按商品写好的提示词");
  });
});
