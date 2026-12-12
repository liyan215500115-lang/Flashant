import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import en from "../../messages/en.json";
import zh from "../../messages/zh.json";
import { I18nProvider } from "@/components/i18n-provider";
import { StudioDetailPanel } from "@/components/studio/detail-panel";
import {
  packCustomCopy,
  packGroupDescription,
  packLockCopy,
  packShotHint,
} from "@/lib/generate/pack-picker-copy";

describe("pack picker copy", () => {
  it("changes the scene group and the in-use and lifestyle lines by category", () => {
    const categories = ["beauty", "fashion", "electronics", "food", "home", "general", ""] as const;
    const scene = categories.map((category) => packGroupDescription("scene", category, "zh"));
    expect(new Set(scene).size).toBe(6);
    expect(packGroupDescription("scene", "", "zh")).toBe(packGroupDescription("scene", "general", "zh"));
    expect(packGroupDescription("scene", "electronics", "zh")).toContain("不要一律戴耳");
    expect(packGroupDescription("scene", "general", "en")).toContain("not default earbuds or apparel");

    const inUse = categories.map((category) => packShotHint("in_use", category, "zh"));
    const lifestyle = categories.map((category) => packShotHint("lifestyle", category, "en"));
    expect(new Set(inUse).size).toBe(6);
    expect(new Set(lifestyle).size).toBe(6);
    expect(packShotHint("in_use", "beauty", "zh")).toBe("正在涂、正在用");
    expect(packShotHint("lifestyle", "electronics", "en")).toContain("not an on-ear close-up");
    expect(packShotHint("scene_atmosphere", "beauty", "zh")).toBe(packShotHint("scene_atmosphere", "electronics", "zh"));
    expect(packShotHint("scene_atmosphere", "food", "en")).toContain("not an action close-up");
    expect(packShotHint("multi_angle", "fashion", "zh")).toBe("单帧另一角度");
    expect(packGroupDescription("angles", "electronics", "en")).toContain("single frame");
    expect(packGroupDescription("angles", "electronics", "zh")).not.toContain("正面/侧面/背面多角度展示");

    expect(packLockCopy("zh").label).toBe("锁定产品与人物一致（套图）");
    expect(packLockCopy("en").help).toContain("not the same still life");
    const custom = packCustomCopy("zh");
    expect(custom.toggle).toContain("默认不用填");
    expect(custom.help).toContain("不填也能按品类自动出对");
    expect(custom.placeholderVisual).toContain("可不填");
    expect(custom.placeholderSpec).toContain("可不填");
  });
});

describe("detail picker", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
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

  async function openPack(label: string) {
    const button = [...(container?.querySelectorAll("button") ?? [])].find((item) =>
      item.textContent?.includes(label),
    );
    if (!button) throw new Error(`pack toggle not found: ${label}`);
    await act(async () => {
      button.click();
    });
  }

  async function clickText(label: string) {
    const button = [...(container?.querySelectorAll("button") ?? [])].find((item) =>
      item.textContent?.includes(label),
    );
    if (!button) throw new Error(`button not found: ${label}`);
    await act(async () => {
      button.click();
    });
  }

  it("shows category copy, keeps electronics in_use off the recommended set, and leaves notes collapsed", async () => {
    await render(
      <I18nProvider locale="zh" messages={zh}>
        <StudioDetailPanel projectId="proj-copy" productImageId="img-1" basePrompt="soft light" />
      </I18nProvider>,
    );
    await openPack("详情图");
    expect(container?.querySelector("[data-testid='pack-group-desc-scene']")?.textContent).toContain("不默认耳机或服装");
    expect(container?.querySelector("[data-testid='pack-shot-hint-in_use']")?.textContent).toContain("按常理使用或互动");
    expect(container?.querySelector("[data-testid='pack-shot-hint-lifestyle']")?.textContent).toContain("更宽真实环境");
    expect(container?.querySelector("[data-testid='pack-shot-hint-scene_atmosphere']")?.textContent).toContain("不是使用动作特写");
    expect(container?.querySelector("[data-testid='pack-lock-help']")?.textContent).toContain("不是把同一张静物场景复制多遍");
    const lockLabel = [...(container?.querySelectorAll("label") ?? [])].find((item) =>
      item.textContent?.includes("锁定产品与人物一致"),
    );
    const lockInput = lockLabel?.querySelector("input");
    expect(lockInput).toBeInstanceOf(HTMLInputElement);
    expect((lockInput as HTMLInputElement).checked).toBe(true);
    expect(container?.textContent).toContain("自定义每张图的描述（可选，默认不用填）");
    expect(container?.querySelector("input[placeholder='选填：补充画面细调（可不填）']")).toBeNull();

    await clickText("3C数码");
    expect(container?.querySelector("[data-testid='pack-group-desc-scene']")?.textContent).toContain("不要一律戴耳");
    expect(container?.querySelector("[data-testid='pack-shot-hint-in_use']")?.textContent).toContain("耳机戴耳");
    expect(container?.querySelector("[data-testid='pack-shot-hint-lifestyle']")?.textContent).toContain("不是戴耳特写");
    const inUse = [...(container?.querySelectorAll("button") ?? [])].find((item) => item.textContent?.startsWith("使用中"));
    const lifestyle = [...(container?.querySelectorAll("button") ?? [])].find((item) => item.textContent?.startsWith("使用场景"));
    expect(inUse?.textContent).not.toContain("荐");
    expect(lifestyle?.textContent).toContain("荐");

    await clickText("美妆护肤");
    expect(container?.querySelector("[data-testid='pack-shot-hint-in_use']")?.textContent).toContain("正在涂、正在用");
    expect(container?.querySelector("[data-testid='pack-group-desc-scene']")?.textContent).not.toBe(
      container?.querySelector("[data-testid='pack-shot-hint-in_use']")?.textContent,
    );

    await clickText("自定义每张图的描述");
    const visual = container?.querySelector("input[placeholder='选填：补充画面细调（可不填）']");
    expect(visual).toBeInstanceOf(HTMLInputElement);
    expect((visual as HTMLInputElement).value).toBe("");
  });

  it("uses the English picker lines when the locale is English", async () => {
    await render(
      <I18nProvider locale="en" messages={en}>
        <StudioDetailPanel projectId="proj-copy-en" productImageId="img-1" basePrompt="soft light" />
      </I18nProvider>,
    );
    await openPack("Detail Images");
    expect(container?.querySelector("[data-testid='pack-group-desc-scene']")?.textContent).toContain("not default earbuds or apparel");
    expect(container?.querySelector("[data-testid='pack-lock-help']")?.textContent).toContain("not the same still life");
    expect(container?.textContent).toContain("Per-shot notes (optional — leave closed)");
    await clickText("食品饮料");
    expect(container?.querySelector("[data-testid='pack-shot-hint-in_use']")?.textContent).toContain("Enjoying, pouring, or serving");
    expect(container?.querySelector("[data-testid='pack-shot-hint-lifestyle']")?.textContent).toContain("Wider dining or kitchen");
  });
});
