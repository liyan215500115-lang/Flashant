import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import zh from "../../messages/zh.json";
import { I18nProvider } from "@/components/i18n-provider";
import { StudioDetailPanel } from "@/components/studio/detail-panel";
import { StylePicker } from "@/components/studio/control-panel/style-picker";
import { fittedEdge, readStyleReferenceFile } from "@/lib/studio/style-reference";

const DATA = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

describe("style reference file", () => {
  it("reads an uploaded image as data, not a blob URL", async () => {
    const file = new File([Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16])], "style.png", {
      type: "image/png",
    });
    const dataUrl = await readStyleReferenceFile(file);
    expect(dataUrl?.startsWith("data:image/png;base64,")).toBe(true);
    expect(dataUrl).not.toContain("blob:");
    expect(await readStyleReferenceFile(new File(["x"], "note.txt", { type: "text/plain" }))).toBeNull();
  });

  it("shrinks a large photo to a 1024 long edge before the data URL is sent", async () => {
    expect(fittedEdge(3000, 2000)).toEqual({ width: 1024, height: 683 });
    const bitmap = { width: 3000, height: 2000, close: vi.fn() };
    vi.stubGlobal("createImageBitmap", vi.fn(async () => bitmap));
    const drawImage = vi.fn();
    const small = "data:image/jpeg;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ({ drawImage }),
      toDataURL: () => small,
    };
    const create = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
      if (tag === "canvas") return canvas as unknown as HTMLCanvasElement;
      return create(tag);
    });
    const file = new File([Uint8Array.from({ length: 32 }, (_, index) => index)], "phone.jpg", { type: "image/jpeg" });
    const url = await readStyleReferenceFile(file);
    expect(canvas.width).toBe(1024);
    expect(canvas.height).toBe(683);
    expect(drawImage).toHaveBeenCalled();
    expect(url).toBe(small);
    expect(url).not.toContain("blob:");
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
});

describe("detail pack style upload", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/api/generate")) {
        return new Response(JSON.stringify({ generated: [], failed: [], requested: 1, completed: 0 }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response("{}", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    container?.remove();
    root = null;
    container = null;
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  async function render(node: ReactNode) {
    await act(async () => {
      root?.render(node);
    });
  }

  async function openAndGenerate() {
    const opener = [...(container?.querySelectorAll("button") ?? [])].find((item) =>
      item.textContent?.includes("详情图"),
    );
    if (!opener) throw new Error("pack panel toggle not found");
    await act(async () => {
      opener.click();
    });
    const generate = [...(container?.querySelectorAll("button") ?? [])].find((item) =>
      item.textContent?.includes("生成"),
    );
    if (!generate) throw new Error("generate button not found");
    await act(async () => {
      generate.click();
    });
    const call = fetchMock.mock.calls.find((item) => String(item[0]).includes("/api/generate"));
    if (!call) throw new Error("generate request not sent");
    return JSON.parse(String((call[1] as RequestInit).body));
  }

  it("sends the uploaded style image and the target language without the lock", async () => {
    await render(
      <I18nProvider locale="zh" messages={zh}>
        <StudioDetailPanel
          projectId="proj-style"
          productImageId="img-1"
          basePrompt="soft light"
          referenceImageUrl="https://cdn.example/product-or-latest.jpg"
          styleReferenceUrl={DATA}
          targetLanguage="de"
          interfaceLanguage="zh"
        />
      </I18nProvider>,
    );
    const body = await openAndGenerate();
    expect(body.styleReferenceUrl).toBe(DATA);
    expect(body.referenceImageUrl).toBeUndefined();
    expect(body.targetLanguage).toBe("de");
    expect(body.interfaceLanguage).toBe("zh");
    expect(body.baseStyle).toBeUndefined();
  });

  it("sends the interface language when no platform language was chosen", async () => {
    await render(
      <I18nProvider locale="fr" messages={zh}>
        <StudioDetailPanel
          projectId="proj-style"
          productImageId="img-1"
          basePrompt="soft light"
          referenceImageUrl="https://cdn.example/product-or-latest.jpg"
          interfaceLanguage="fr"
        />
      </I18nProvider>,
    );
    const body = await openAndGenerate();
    expect(body.styleReferenceUrl).toBeUndefined();
    expect(body.referenceImageUrl).toBeUndefined();
    expect(body.targetLanguage).toBeUndefined();
    expect(body.interfaceLanguage).toBe("fr");
  });

  it("gives the style picker a data URL for the uploaded file", async () => {
    const onReferenceImage = vi.fn();
    await render(
      <I18nProvider locale="zh" messages={zh}>
        <StylePicker value={null} onChange={vi.fn()} onReferenceImage={onReferenceImage} />
      </I18nProvider>,
    );
    const input = container?.querySelector('input[type="file"]');
    if (!(input instanceof HTMLInputElement)) throw new Error("file input not found");
    const file = new File([Uint8Array.from({ length: 24 }, (_, index) => index + 1)], "ref.png", { type: "image/png" });
    await act(async () => {
      Object.defineProperty(input, "files", { value: [file] });
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(onReferenceImage).toHaveBeenCalled();
    const sent = String(onReferenceImage.mock.calls.at(-1)?.[0]);
    expect(sent.startsWith("data:image/png;base64,")).toBe(true);
    expect(sent).not.toContain("blob:");
  });
});
