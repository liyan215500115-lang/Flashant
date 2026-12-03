import { readFileSync } from "node:fs";
import path from "node:path";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { toast } from "sonner";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import zh from "../../messages/zh.json";
import en from "../../messages/en.json";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { I18nProvider } from "@/components/i18n-provider";
import type { JsonMessage } from "@/lib/translate";

/** Present so a next/link click would cancel navigation. These anchors must not. */
const CLIENT_ROUTER = {} as never;

const downloadUrls = vi.hoisted(() => vi.fn(async () => ({ failed: 0, total: 1 })));
const downloadBlob = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());
const replace = vi.hoisted(() => vi.fn());
const searchParams = vi.hoisted(() => ({ value: "" }));

vi.mock("@/lib/download-image", () => ({
  downloadUrls,
  downloadBlob,
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "proj_lotion" }),
  useRouter: () => ({ push, replace, prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(searchParams.value),
}));

import ProductDetailPage from "@/app/(dashboard)/projects/[id]/page";

const QUOTA_OK = {
  used: 62,
  limit: 100,
  allowed: true,
  balance: 38,
  tier: "PRO",
  allotmentConfigured: true,
  quotaKnown: true,
};

function project(options: {
  originals?: number;
  generated?: number;
  title?: string;
}) {
  const originals = options.originals ?? 1;
  const generated = options.generated ?? 2;
  return {
    id: "proj_lotion",
    title: options.title ?? "乳液",
    status: generated > 0 ? "GENERATED" : "DRAFT",
    errorMessage: null,
    promptTemplate: null,
    tasks: [],
    productImages: Array.from({ length: originals }, (_, index) => ({
      id: `src_${index + 1}`,
      originalUrl: `https://cdn.example/source-${index + 1}.png`,
      fileName: `source-${index + 1}.png`,
      mimeType: "image/png",
    })),
    generatedImages: Array.from({ length: generated }, (_, index) => ({
      id: `gen_${index + 1}`,
      productImageId: "src_1",
      url: `https://cdn.example/gen-${index + 1}.png`,
      s3Key: `generated/gen-${index + 1}.png`,
      status: "SUCCEEDED",
      promptUsed: "soft light",
      errorMessage: null,
      createdAt: "2026-11-20T00:00:00.000Z",
    })),
  };
}

describe("project detail page paths", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;
  let quotaOpen = true;
  let brandPresets: { id: string; name: string; logoUrl: string | null }[] = [];
  let overlayPut: "ok" | "hang" | "fail" = "ok";

  beforeEach(() => {
    downloadUrls.mockClear();
    downloadUrls.mockResolvedValue({ failed: 0, total: 1 });
    downloadBlob.mockClear();
    push.mockClear();
    replace.mockClear();
    searchParams.value = "";
    brandPresets = [];
    quotaOpen = true;
    overlayPut = "ok";
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/brand-presets")) {
        return Response.json({ presets: brandPresets });
      }
      if (url.includes("/logo-overlay") && init?.method === "PUT") {
        if (overlayPut === "fail") return new Response("no", { status: 500 });
        if (overlayPut === "hang") {
          return new Promise((_resolve, reject) => {
            const abort = () => reject(new DOMException("Aborted", "AbortError"));
            if (init.signal?.aborted) abort();
            else init.signal?.addEventListener("abort", abort, { once: true });
          });
        }
        return Response.json({ logoOverlay: JSON.parse(String(init.body)) });
      }
      if (url.includes("/logo-export") && init?.method === "POST") {
        return new Response(new Uint8Array([9, 9, 9]), {
          headers: {
            "content-type": "image/png",
            "content-disposition": 'attachment; filename="flashant-logo.png"',
          },
        });
      }
      if (url.includes("/api/quota")) {
        if (!quotaOpen) return new Response("no", { status: 500 });
        return Response.json(QUOTA_OK);
      }
      if (url.includes("/api/products/proj_lotion") && (!init?.method || init.method === "GET")) {
        return Response.json({ project: currentProject });
      }
      if (url.includes("/api/products/proj_lotion") && init?.method === "DELETE") {
        return Response.json({ ok: true });
      }
      if (url.includes("/images") && init?.method === "DELETE") {
        return Response.json({ ok: true });
      }
      return new Response("not found", { status: 404 });
    }));
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root?.unmount();
    });
    container?.remove();
    root = null;
    container = null;
    vi.unstubAllGlobals();
  });

  let currentProject = project({});

  function render(messages: JsonMessage = zh) {
    act(() => {
      root?.render(
        <AppRouterContext.Provider value={CLIENT_ROUTER}>
          <I18nProvider locale={messages === en ? "en" : "zh"} messages={messages}>
            <ProductDetailPage />
          </I18nProvider>
        </AppRouterContext.Provider>,
      );
    });
  }

  function expectDocumentNavigation(element: Element | null | undefined) {
    expect(element).not.toBeNull();
    expect(element?.tagName).toBe("A");
    const event = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    act(() => {
      element?.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(false);
  }

  async function waitFor(predicate: () => boolean) {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      if (predicate()) return;
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
      });
    }
    throw new Error(container?.textContent ?? document.body.textContent ?? "not found");
  }

  function button(testId: string) {
    return container?.querySelector(`[data-testid='${testId}']`) as HTMLButtonElement | HTMLAnchorElement | null;
  }

  it("wires back, quota, download, publish, studio, select, and per-image actions", async () => {
    currentProject = project({ originals: 1, generated: 2 });
    render();
    await waitFor(() => (container?.textContent ?? "").includes("38/100"));

    const back = button("back-to-projects");
    expect(back?.getAttribute("href")).toBe("/projects");
    expect(back?.querySelector("button")).toBeNull();
    expectDocumentNavigation(back);

    const quota = container?.querySelector("[data-testid='quota-badge']");
    expect(quota?.textContent).toContain("本月剩余");
    expect(quota?.textContent).toContain("38/100");
    expect(quota?.className).toContain("whitespace-nowrap");
    expect(quota?.className).not.toMatch(/truncate|ellipsis/);
    expect(container?.querySelector("h1")?.contains(quota as Node)).toBe(false);
    expect(container?.querySelector("[data-testid='status-pill']")?.textContent).toBe("已生成");
    expect(container?.querySelector("[data-testid='shot-count']")?.textContent).toBe("2 张");
    expect(container?.querySelector("[data-testid='shot-sub']")?.textContent).toContain("另有 1 张原图");
    expect(container?.textContent).not.toContain("全部生成完成");
    expect(container?.textContent).not.toContain("全部完成");

    const download = button("action-download") as HTMLButtonElement;
    const publish = button("action-publish");
    const studio = [...(container?.querySelectorAll("[data-studio='true']") ?? [])];
    expect(download.disabled).toBe(false);
    expect(download.getAttribute("data-emphasis")).toBe("primary");
    expect(publish?.getAttribute("href")).toBe("/projects/proj_lotion/publish");
    expect(publish?.querySelector("button")).toBeNull();
    expectDocumentNavigation(publish);
    expect(container?.querySelector("[data-testid='logo-choice']")).toBeNull();
    expect(studio.length).toBeGreaterThan(0);
    for (const link of studio) {
      expect(link.getAttribute("href")).toBe("/studio?projectId=proj_lotion");
      expect(link.querySelector("button")).toBeNull();
      expectDocumentNavigation(link);
    }
    const continueLink = container?.querySelector("[data-testid='gallery-continue']");
    expect(continueLink?.textContent).toContain("在工作室继续生成");
    expect(continueLink?.getAttribute("href")).toBe("/studio?projectId=proj_lotion");
    const studioAction = button("action-studio");
    expect(studioAction?.textContent).toContain("继续编辑");
    expect(studioAction?.textContent).not.toContain("打开工作室");
    expect(studioAction?.tagName).toBe("A");
    expect(studioAction?.getAttribute("data-emphasis")).toBeNull();

    download.click();
    await act(async () => {
      await Promise.resolve();
    });
    expect(downloadUrls).toHaveBeenCalledTimes(1);
    const batch = downloadUrls.mock.calls[0][0] as { url: string }[];
    expect(batch.map((item) => item.url)).toEqual([
      "/api/generated-images/gen_1/file",
      "/api/generated-images/gen_2/file",
    ]);

    downloadUrls.mockClear();
    const perImage = [...(container?.querySelectorAll("[data-kind='generated'] [data-testid='shot-download']") ?? [])] as HTMLButtonElement[];
    expect(perImage).toHaveLength(2);
    perImage[0].click();
    perImage[1].click();
    await act(async () => {
      await Promise.resolve();
    });
    expect(downloadUrls.mock.calls.map((call) => call[0][0].url)).toEqual([
      "/api/generated-images/gen_1/file",
      "/api/generated-images/gen_2/file",
    ]);

    const edit = container?.querySelector("[data-kind='generated'] [data-testid='shot-edit']") as HTMLButtonElement;
    expect(edit.tagName).toBe("BUTTON");
    expect(edit.getAttribute("title")).toContain("不会打开工作室");
    edit.click();
    await waitFor(() => /编辑图片|加载中|图片加载失败/.test(document.body.textContent ?? ""));
    expect(push).not.toHaveBeenCalled();

    (container?.querySelector("[data-testid='shot-delete']") as HTMLButtonElement).click();
    await waitFor(() => (document.body.textContent ?? "").includes("删除"));

    (button("action-select") as HTMLButtonElement).click();
    await waitFor(() => button("action-done") !== null);
    expect(container?.querySelector("[data-testid='quota-badge']")).not.toBeNull();
    expect(container?.querySelector("[data-testid='project-toolbar'] [data-testid='quota-badge']")).toBeNull();
    expect(container?.querySelector("[data-testid='shot-edit']")).toBeNull();
    expect(container?.querySelector("[data-testid='gallery-continue']")).toBeNull();

    await act(async () => {
      (container?.querySelector("[data-testid='shot-open']") as HTMLButtonElement).click();
    });
    const batchDelete = button("action-batch-delete") as HTMLButtonElement;
    expect(batchDelete.disabled).toBe(false);
    batchDelete.click();
    await waitFor(() => (document.body.textContent ?? "").includes("删除"));

    (button("action-done") as HTMLButtonElement).click();
    await waitFor(() => button("action-download") !== null);
    expect(button("action-done")).toBeNull();
  });

  it("reloads a failed quota without showing 0/0 or unlimited", async () => {
    currentProject = project({});
    quotaOpen = false;
    render();
    await waitFor(() => (container?.textContent ?? "").includes("本月剩余 — 重新读取"));
    expect(container?.textContent).not.toContain("0/0");
    expect(container?.textContent).not.toMatch(/无限|unlimited/);
    const retry = container?.querySelector("[data-testid='quota-retry']") as HTMLButtonElement;
    expect(retry.tagName).toBe("BUTTON");
    quotaOpen = true;
    retry.click();
    await waitFor(() => (container?.textContent ?? "").includes("38/100"));
    expect(container?.textContent).not.toContain("重新读取");
  });

  it("keeps Continue editing on a native studio anchor in English", async () => {
    currentProject = project({ originals: 1, generated: 2 });
    render(en);
    await waitFor(() => (button("action-studio")?.textContent ?? "").includes("Continue editing"));
    const studio = button("action-studio");
    expect(studio?.textContent).not.toContain("Open studio");
    expect(studio?.tagName).toBe("A");
    expect(studio?.querySelector("button")).toBeNull();
    expect(studio?.getAttribute("href")).toBe("/studio?projectId=proj_lotion");
    expectDocumentNavigation(studio);
    expect(button("action-download")?.getAttribute("data-emphasis")).toBe("primary");
    expect(studio?.getAttribute("data-emphasis")).toBeNull();
    expect(container?.textContent).toContain("Continue in studio");
  });

  it("uses the locked English quota failure copy", async () => {
    currentProject = project({});
    quotaOpen = false;
    render(en);
    await waitFor(() => (container?.textContent ?? "").includes("Remaining this month — Reload"));
    expect(container?.textContent).not.toContain("0/0");
  });

  it("disables download, publish, and select on an empty project and still deletes it", async () => {
    currentProject = project({ originals: 0, generated: 0 });
    render();
    await waitFor(() => (container?.textContent ?? "").includes("还没有成片"));
    const download = button("action-download") as HTMLButtonElement;
    const publish = button("action-publish") as HTMLButtonElement;
    const select = button("action-select") as HTMLButtonElement;
    const remove = button("action-delete") as HTMLButtonElement;
    expect(download.disabled).toBe(true);
    expect(publish.tagName).toBe("BUTTON");
    expect(publish.disabled).toBe(true);
    expect(publish.hasAttribute("href")).toBe(false);
    expect(select.disabled).toBe(true);
    expect(remove.disabled).toBe(false);
    expect(button("action-studio")?.getAttribute("data-emphasis")).toBe("primary");
    expect(button("action-studio")?.getAttribute("href")).toBe("/studio?projectId=proj_lotion");
    expectDocumentNavigation(button("action-studio"));
    expect(container?.querySelector("[data-testid='gallery-empty-title']")?.textContent).toBe("还没有成片");
    const emptyStudio = container?.querySelector("[data-testid='gallery-empty-studio']");
    expect(emptyStudio?.getAttribute("href")).toBe("/studio?projectId=proj_lotion");
    expect(emptyStudio?.textContent).toContain("继续编辑");
    expect(button("action-studio")?.textContent).toContain("继续编辑");
    expectDocumentNavigation(emptyStudio);
    expect(container?.querySelector("[data-testid='status-pill']")?.textContent).toBe("未生成");
    expect(container?.querySelector("[data-testid='shot']")).toBeNull();

    downloadUrls.mockClear();
    download.click();
    publish.click();
    select.click();
    expect(downloadUrls).not.toHaveBeenCalled();
    expect(button("action-done")).toBeNull();
    expect(publish.getAttribute("href")).toBeNull();

    remove.click();
    await waitFor(() => (document.body.textContent ?? "").includes("确认删除"));
  });

  it("keeps select and delete usable when only the original exists", async () => {
    currentProject = project({ originals: 1, generated: 0 });
    render();
    await waitFor(() => (container?.textContent ?? "").includes("已有 1 张原图"));
    const download = button("action-download") as HTMLButtonElement;
    const publish = button("action-publish") as HTMLButtonElement;
    const select = button("action-select") as HTMLButtonElement;
    expect(download.disabled).toBe(true);
    expect(publish.disabled).toBe(true);
    expect(select.disabled).toBe(false);
    expect((button("action-delete") as HTMLButtonElement).disabled).toBe(false);
    expect(button("action-studio")?.getAttribute("data-emphasis")).toBe("primary");
    expect(container?.querySelector("[data-testid='shot-count']")?.textContent).toBe("0 张");
    expect(container?.querySelector("[data-testid='status-pill']")?.textContent).toBe("未生成");
    expect(container?.querySelectorAll("[data-testid='shot']")).toHaveLength(1);
    download.click();
    expect(downloadUrls).not.toHaveBeenCalled();
    select.click();
    await waitFor(() => button("action-done") !== null);
  });

  it("keeps download and publish direct when the account has no logo", async () => {
    currentProject = project({ originals: 1, generated: 2 });
    render();
    await waitFor(() => button("action-overlay") !== null);
    expect(container?.querySelector("[data-testid='project-toolbar'] [data-testid='action-overlay']")).toBeNull();
    expect(button("action-overlay")?.className).toContain("pd-btn-outline");
    (button("action-download") as HTMLButtonElement).click();
    await act(async () => { await Promise.resolve(); });
    expect(container?.querySelector("[data-testid='logo-choice']")).toBeNull();
    expect(downloadUrls).toHaveBeenCalledTimes(1);
    expect(button("action-publish")?.getAttribute("href")).toBe("/projects/proj_lotion/publish");
    expectDocumentNavigation(button("action-publish"));
    expect(container?.querySelector("[data-testid='logo-choice']")).toBeNull();
    expect(push).not.toHaveBeenCalled();
  });

  it("asks before download or publish when a logo exists, and defaults to the clean file", async () => {
    brandPresets = [{ id: "brand_1", name: "雾桐", logoUrl: "https://cdn.example/logo.png" }];
    currentProject = project({ originals: 1, generated: 2 });
    render();
    await waitFor(() => button("action-overlay") !== null);
    (button("action-download") as HTMLButtonElement).click();
    await waitFor(() => container?.querySelector("[data-testid='logo-choice']") !== null);
    expect(container?.textContent).toContain("下载原文件（无 logo）");
    expect(container?.textContent).toContain("下载带 logo 的版本");
    expect(container?.textContent).toContain("两种都要（两个文件夹）");
    expect(container?.textContent).not.toContain("下载原图");
    expect(container?.querySelector("[data-testid='logo-choice-clean']")?.getAttribute("data-checked")).toBe("true");
    expect(downloadUrls).not.toHaveBeenCalled();

    (container?.querySelector("[data-testid='logo-choice-confirm']") as HTMLButtonElement).click();
    await act(async () => { await Promise.resolve(); });
    expect(downloadUrls).toHaveBeenCalledTimes(1);
    expect(downloadBlob).not.toHaveBeenCalled();

    downloadUrls.mockClear();
    const publish = button("action-publish") as HTMLAnchorElement;
    const openChoice = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    act(() => {
      publish.dispatchEvent(openChoice);
    });
    expect(openChoice.defaultPrevented).toBe(true);
    await waitFor(() => container?.querySelector("[data-testid='logo-choice']")?.getAttribute("data-kind") === "publish");
    expect(publish.tagName).toBe("A");
    expect(publish.getAttribute("href")).toBe("/projects/proj_lotion/publish");
    expect(container?.textContent).toContain("发布原文件（无 logo）");
    expect(container?.textContent).toContain("发布带 logo 的版本");
    expect(container?.textContent).not.toContain("两种都要");
    expect(container?.textContent).not.toContain("发布原图");
    expect(push).not.toHaveBeenCalled();
    (container?.querySelector("[data-testid='logo-choice-cancel']") as HTMLButtonElement).click();
    await act(async () => { await Promise.resolve(); });
    expect(push).not.toHaveBeenCalled();
  });

  it("loads the chosen publish page with a document navigation when a logo exists", async () => {
    brandPresets = [{ id: "brand_1", name: "雾桐", logoUrl: "https://cdn.example/logo.png" }];
    currentProject = project({ originals: 1, generated: 2 });
    const assign = vi.fn();
    const previous = window.location;
    Object.defineProperty(window, "location", {
      configurable: true,
      value: { assign, href: "https://flashant.cn/projects/proj_lotion", origin: "https://flashant.cn" },
    });
    try {
      render();
      await waitFor(() => button("action-publish") !== null);
      (button("action-publish") as HTMLAnchorElement).click();
      await waitFor(() => container?.querySelector("[data-testid='logo-choice']")?.getAttribute("data-kind") === "publish");
      (container?.querySelector("[data-testid='logo-choice-confirm']") as HTMLButtonElement).click();
      await act(async () => { await Promise.resolve(); });
      expect(assign).toHaveBeenCalledTimes(1);
      expect(assign).toHaveBeenCalledWith("/projects/proj_lotion/publish");
      expect(String(assign.mock.calls[0][0])).not.toContain("vercel.app");
      expect(push).not.toHaveBeenCalled();

      (button("action-publish") as HTMLAnchorElement).click();
      await waitFor(() => container?.querySelector("[data-testid='logo-choice-logo']") !== null);
      (container?.querySelector("[data-testid='logo-choice-logo']") as HTMLButtonElement).click();
      await act(async () => { await Promise.resolve(); });
      (container?.querySelector("[data-testid='logo-choice-confirm']") as HTMLButtonElement).click();
      await act(async () => { await Promise.resolve(); });
      expect(assign).toHaveBeenCalledTimes(2);
      expect(assign).toHaveBeenLastCalledWith("/projects/proj_lotion/publish?variant=logo");
      expect(push).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(window, "location", { configurable: true, value: previous });
    }
  });

  it("downloads the logo version only after that choice is confirmed", async () => {
    brandPresets = [{ id: "brand_1", name: "雾桐", logoUrl: "https://cdn.example/logo.png" }];
    currentProject = project({ originals: 1, generated: 1 });
    render();
    await waitFor(() => button("action-download") !== null);
    (container?.querySelector("[data-testid='shot-download']") as HTMLButtonElement).click();
    await waitFor(() => (container?.textContent ?? "").includes("下载这张成片"));
    (container?.querySelector("[data-testid='logo-choice-logo']") as HTMLButtonElement).click();
    await act(async () => { await Promise.resolve(); });
    expect(container?.querySelector("[data-testid='logo-choice-logo']")?.getAttribute("data-checked")).toBe("true");
    (container?.querySelector("[data-testid='logo-choice-confirm']") as HTMLButtonElement).click();
    await act(async () => { await Promise.resolve(); });
    expect(downloadUrls).not.toHaveBeenCalled();
    expect(downloadBlob).toHaveBeenCalled();
  });

  it("does not open a choice sheet or fire downloads from disabled controls", async () => {
    brandPresets = [{ id: "brand_1", name: "雾桐", logoUrl: "https://cdn.example/logo.png" }];
    currentProject = project({ originals: 0, generated: 0 });
    render();
    await waitFor(() => (container?.textContent ?? "").includes("叠 logo"));
    const download = button("action-download") as HTMLButtonElement;
    const publish = button("action-publish") as HTMLButtonElement;
    expect(download.disabled).toBe(true);
    expect(publish.disabled).toBe(true);
    expect(button("action-studio")?.getAttribute("data-emphasis")).toBe("primary");
    download.click();
    publish.click();
    expect(downloadUrls).not.toHaveBeenCalled();
    expect(container?.querySelector("[data-testid='logo-choice']")).toBeNull();
    (button("action-overlay") as HTMLButtonElement).click();
    await waitFor(() => (container?.textContent ?? "").includes("先生成成片，再把 logo 叠上去。"));
    expect(button("logo-panel-studio")?.getAttribute("href")).toBe("/studio?projectId=proj_lotion");
    expect(button("logo-panel-studio")?.getAttribute("data-emphasis")).toBe("primary");
    expectDocumentNavigation(button("logo-panel-studio"));
    expect(container?.querySelector("[data-testid='logo-choice']")).toBeNull();
  });

  it("links to settings with a return path and opens the panel when coming back", async () => {
    currentProject = project({ originals: 1, generated: 2 });
    render();
    await waitFor(() => button("action-overlay") !== null);
    (button("action-overlay") as HTMLButtonElement).click();
    await waitFor(() => (container?.textContent ?? "").includes("还没有品牌 logo"));
    const link = button("logo-settings-link");
    expect(link?.tagName).toBe("A");
    expect(link?.getAttribute("href")).toBe("/settings?return=%2Fprojects%2Fproj_lotion#brand-presets");
    expect(link?.querySelector("button")).toBeNull();

    act(() => { root?.unmount(); });
    searchParams.value = "overlay=open";
    root = createRoot(container!);
    render();
    await waitFor(() => container?.querySelector("[data-testid='logo-panel']") !== null);
    expect(replace).toHaveBeenCalledWith("/projects/proj_lotion", { scroll: false });
  });

  it("hides tile actions while the logo preview is on", async () => {
    brandPresets = [{ id: "brand_1", name: "雾桐", logoUrl: "https://cdn.example/logo.png" }];
    currentProject = project({ originals: 1, generated: 2 });
    render();
    await waitFor(() => button("logo-preview-toggle") !== null);
    expect(button("logo-preview-toggle")?.textContent).toBe("预览 logo");
    (button("logo-preview-toggle") as HTMLButtonElement).click();
    await waitFor(() => button("logo-preview-toggle")?.textContent === "退出预览");
    expect(container?.textContent).not.toContain("查看原图");
    expect(container?.querySelector("[data-testid='shot-download']")).toBeNull();
    expect(container?.querySelector("[data-testid='shot-edit']")).toBeNull();
    expect(container?.querySelector("[data-testid='logo-mark']")).not.toBeNull();
  });

  it("opens the same panel from selection with the chosen shots pre-checked", async () => {
    brandPresets = [{ id: "brand_1", name: "雾桐", logoUrl: "https://cdn.example/logo.png" }];
    currentProject = project({ originals: 1, generated: 2 });
    render();
    await waitFor(() => button("action-select") !== null);
    (button("action-select") as HTMLButtonElement).click();
    await waitFor(() => button("action-overlay-selected") !== null);
    const batch = button("action-overlay-selected") as HTMLButtonElement;
    expect(batch.disabled).toBe(true);
    batch.click();
    expect(container?.querySelector("[data-testid='logo-panel']")).toBeNull();
    (container?.querySelector("[data-kind='generated'] [data-testid='shot-open']") as HTMLButtonElement).click();
    await act(async () => { await Promise.resolve(); });
    expect(batch.disabled).toBe(false);
    batch.click();
    await waitFor(() => container?.querySelector("[data-testid='logo-panel']") !== null);
    const checked = container?.querySelector("[data-testid='logo-apply'][aria-pressed='true']");
    expect(checked?.getAttribute("data-shot-id")).toBe("gen_1");
  });

  async function openLogoPanel() {
    brandPresets = [{ id: "brand_1", name: "雾桐", logoUrl: "https://cdn.example/logo.png" }];
    currentProject = project({ originals: 1, generated: 2 });
    render();
    await waitFor(() => button("action-overlay") !== null);
    (button("action-overlay") as HTMLButtonElement).click();
    await waitFor(() => button("logo-save") !== null);
  }

  it("keeps cancel, escape, and the backdrop usable while an overlay save is in flight", async () => {
    overlayPut = "hang";
    await openLogoPanel();
    const thumbs = [...(container?.querySelectorAll("[data-testid='logo-apply'] img") ?? [])];
    expect(thumbs.length).toBeGreaterThan(1);
    for (const thumb of thumbs) expect(thumb.getAttribute("loading")).toBe("lazy");
    const frame = container?.querySelector(".pd-logo-frame") as HTMLElement;
    expect(frame.style.aspectRatio).toMatch(/\d+\s*\/\s*\d+/);
    expect(frame.style.getPropertyValue("--pd-logo-ar")).not.toBe("");
    expect(frame.style.height).not.toBe("100%");

    (button("logo-save") as HTMLButtonElement).click();
    await waitFor(() => (button("logo-save") as HTMLButtonElement).disabled === true);
    const cancel = button("logo-cancel") as HTMLButtonElement;
    expect(cancel.disabled).toBe(false);
    (container?.querySelector(".pd-dim") as HTMLButtonElement).click();
    await waitFor(() => container?.querySelector("[data-testid='logo-panel']") === null);

    act(() => { root?.unmount(); });
    root = createRoot(container!);
    await openLogoPanel();
    (button("logo-save") as HTMLButtonElement).click();
    await waitFor(() => (button("logo-save") as HTMLButtonElement).disabled === true);
    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    });
    await waitFor(() => container?.querySelector("[data-testid='logo-panel']") === null);
    const calls = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls.map((call) => String(call[0]));
    expect(calls.some((url) => url.includes("/logo-export"))).toBe(false);
    expect(calls.some((url) => url.includes("/logo-overlay"))).toBe(true);
  });

  it("unlocks the overlay panel and toasts when the preference write fails or times out", async () => {
    const error = vi.spyOn(toast, "error").mockImplementation(() => "");
    try {
      overlayPut = "fail";
      await openLogoPanel();
      (button("logo-save") as HTMLButtonElement).click();
      await waitFor(() => error.mock.calls.length > 0);
      expect(button("logo-save")?.hasAttribute("disabled")).toBe(false);
      expect(button("logo-cancel")?.hasAttribute("disabled")).toBe(false);
      expect(container?.querySelector("[data-testid='logo-panel']")).not.toBeNull();
      expect(error).toHaveBeenCalledWith("没能记下叠法，请重试");

      act(() => { root?.unmount(); });
      overlayPut = "hang";
      error.mockClear();
      root = createRoot(container!);
      await openLogoPanel();
      vi.useFakeTimers();
      (button("logo-save") as HTMLButtonElement).click();
      await act(async () => {
        await Promise.resolve();
      });
      expect((button("logo-cancel") as HTMLButtonElement).disabled).toBe(false);
      await act(async () => {
        vi.advanceTimersByTime(12_000);
      });
      expect(error).toHaveBeenCalledWith("没能记下叠法，请重试");
      expect((button("logo-save") as HTMLButtonElement).disabled).toBe(false);
      expect(container?.querySelector("[data-testid='logo-panel']")).not.toBeNull();
    } finally {
      vi.useRealTimers();
      error.mockRestore();
    }
  });

  it("caps the logo sheet to the viewport and keeps the frame on the image ratio", () => {
    const css = readFileSync(path.join(process.cwd(), "src/components/project/project-detail.css"), "utf8");
    const frame = css.match(/\.project-detail \.pd-logo-frame \{[^}]+\}/)?.[0] ?? "";
    expect(frame).toContain("max-height: 100%");
    expect(frame).toContain("height: auto");
    expect(frame.split("\n").some((line) => /^\s*height:\s*100%/.test(line))).toBe(false);
    expect(css).toContain("height: min(720px, calc(100vh - 48px))");
    expect(css).toMatch(/\.pd-logo-side \{[^}]*overflow:\s*auto/s);
  });
});
