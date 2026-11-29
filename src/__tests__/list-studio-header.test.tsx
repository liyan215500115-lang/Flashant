import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import path from "node:path";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import zh from "../../messages/zh.json";
import en from "../../messages/en.json";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { I18nProvider } from "@/components/i18n-provider";
import type { JsonMessage } from "@/lib/translate";
import ProductsPage from "@/app/(dashboard)/projects/page";
import { StudioPageHeader } from "@/components/studio/studio-page-header";

const CLIENT_ROUTER = {} as never;
const ROOT = path.resolve(__dirname, "../..");

type Row = {
  id: string;
  title: string;
  status: string;
  errorMessage: null;
  productImages: [];
  generatedImages: [];
  promptTemplate: null;
};

function row(id: string, title: string, status: string): Row {
  return { id, title, status, errorMessage: null, productImages: [], generatedImages: [], promptTemplate: null };
}

describe("projects list filters and studio header", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;
  let projects: Row[] = [];

  beforeEach(() => {
    projects = [
      row("p1", "乳液", "GENERATED"),
      row("p2", "精华液", "DRAFT"),
    ];
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes("/api/products") && (!init?.method || init.method === "GET")) {
        return Response.json({ projects });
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

  function render(messages: JsonMessage = zh, node: ReactNode = <ProductsPage />) {
    act(() => {
      root?.render(
        <AppRouterContext.Provider value={CLIENT_ROUTER}>
          <I18nProvider locale={messages === en ? "en" : "zh"} messages={messages}>
            {node}
          </I18nProvider>
        </AppRouterContext.Provider>,
      );
    });
  }

  async function waitFor(predicate: () => boolean) {
    for (let attempt = 0; attempt < 40; attempt += 1) {
      if (predicate()) return;
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
    }
    throw new Error(container?.textContent ?? "not found");
  }

  function press(element: Element, key: string) {
    act(() => {
      element.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
    });
  }

  const STATUS_ZH = ["全部状态", "草稿", "生成中", "已生成", "待审核", "已发布", "失败"];
  const STATUS_EN = ["All statuses", "Draft", "Generating", "Generated", "Pending review", "Published", "Failed"];

  it("renders a custom status menu with seven options and no native select", async () => {
    render();
    await waitFor(() => (container?.textContent ?? "").includes("共"));
    expect(container?.querySelector("[data-testid='project-filters'] select")).toBeNull();
    expect(container?.querySelector("select")).toBeNull();

    const trigger = container?.querySelector("[data-testid='filter-status-trigger']") as HTMLButtonElement;
    expect(trigger.tagName).toBe("BUTTON");
    expect(trigger.getAttribute("aria-haspopup")).toBe("listbox");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    trigger.click();
    await waitFor(() => trigger.getAttribute("aria-expanded") === "true");

    const combo = container?.querySelector("[data-testid='filter-status']");
    const menu = container?.querySelector("[data-testid='filter-status-menu']") as HTMLElement;
    expect(menu.parentElement).toBe(combo);
    expect(menu.hidden).toBe(false);
    expect(menu.style.position).toBe("absolute");
    expect(menu.style.left).toBe("0px");
    expect(menu.style.right).toBe("0px");
    expect(menu.style.top).toBe("calc(100% + 4px)");
    expect(combo?.querySelector("button")).toBe(trigger);

    const labels = [...menu.querySelectorAll("[role='option']")].map((option) => option.textContent?.trim());
    expect(labels).toEqual(STATUS_ZH);
    expect(menu.querySelector("[aria-selected='true']")?.textContent).toContain("全部状态");
    expect(menu.querySelector("[aria-selected='true'] .pl-tick")).not.toBeNull();

    const sort = container?.querySelector("[data-testid='filter-sort']");
    expect(sort?.classList.contains("pl-combo")).toBe(true);
    expect(combo?.classList.contains("pl-combo")).toBe(true);
    expect(sort?.getAttribute("style")).toBeNull();
    expect(combo?.getAttribute("style")).toBeNull();
    const css = readFileSync(path.join(ROOT, "src/components/projects/projects-list.css"), "utf8");
    expect(css).toContain("flex: 0 0 148px");
    expect(css).toContain("width: 148px");
    expect(css).toContain("height: 36px");
    expect(css).toContain("outline: 2px solid var(--pl-primary)");
    expect(css).toContain("outline-offset: 2px");
    expect(css).toMatch(/@media \(max-width: 800px\)/);
    expect(css).toContain("calc(50% - 4px)");
    expect(css).toContain("height: 44px");
    expect(css).toContain("max-width: 1120px");
    expect(css).toContain("align-items: flex-start");
  });

  it("moves with the arrow keys, selects with Enter, and closes on Escape or an outside click", async () => {
    render();
    await waitFor(() => (container?.textContent ?? "").includes("乳液"));
    const trigger = container?.querySelector("[data-testid='filter-status-trigger']") as HTMLButtonElement;
    press(trigger, "ArrowDown");
    await waitFor(() => trigger.getAttribute("aria-expanded") === "true");
    press(trigger, "Enter");
    await waitFor(() => trigger.getAttribute("aria-expanded") === "false");
    expect(trigger.textContent).toContain("草稿");
    expect(container?.textContent).toContain("精华液");
    expect(container?.textContent).not.toContain("乳液");

    press(trigger, " ");
    await waitFor(() => trigger.getAttribute("aria-expanded") === "true");
    const sortTrigger = container?.querySelector("[data-testid='filter-sort-trigger']") as HTMLButtonElement;
    sortTrigger.click();
    await waitFor(() => trigger.getAttribute("aria-expanded") === "false");
    expect(sortTrigger.getAttribute("aria-expanded")).toBe("true");
    press(sortTrigger, "Escape");
    expect(sortTrigger.getAttribute("aria-expanded")).toBe("false");

    sortTrigger.click();
    await waitFor(() => sortTrigger.getAttribute("aria-expanded") === "true");
    act(() => {
      document.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    });
    expect(sortTrigger.getAttribute("aria-expanded")).toBe("false");

    const titles = () => [...(container?.querySelectorAll("h3") ?? [])].map((node) => node.textContent);
    expect(titles()).toEqual(["精华液"]);
    press(trigger, "ArrowUp");
    press(trigger, "Enter");
    await waitFor(() => (container?.textContent ?? "").includes("乳液"));
    sortTrigger.click();
    const oldest = container?.querySelector("[data-testid='filter-sort-menu'] [data-value='oldest']") as HTMLButtonElement;
    oldest.click();
    await waitFor(() => titles()[0] === "精华液");
    expect(titles()).toEqual(["精华液", "乳液"]);
  });

  it("keeps the count subtitle and the New link when the list is empty, and hides the filters", async () => {
    projects = [];
    render();
    await waitFor(() => (container?.querySelector("[data-testid='project-count']")?.textContent ?? "").includes("0"));
    const count = container?.querySelector("[data-testid='project-count']")?.textContent ?? "";
    expect(count.replace(/\s+/g, "")).toBe("共0个项目");
    expect(container?.querySelector("h1")?.textContent).toBe("我的项目");
    expect(container?.querySelector("[data-testid='project-filters']")).toBeNull();
    const create = container?.querySelector("[data-testid='new-project']");
    expect(create?.tagName).toBe("A");
    expect(create?.getAttribute("href")).toBe("/studio");
    expect(create?.textContent).toContain("新建");
    expect(container?.textContent).toContain("还没有项目");
    expect(container?.querySelector("h1")?.textContent).not.toContain("上传产品图");
  });

  it("uses the English empty-list copy", async () => {
    projects = [];
    render(en);
    await waitFor(() => (container?.textContent ?? "").includes("My Projects"));
    expect(container?.querySelector("h1")?.textContent).toBe("My Projects");
    const count = container?.querySelector("[data-testid='project-count']")?.textContent ?? "";
    expect(count).toContain("0");
    expect(count).toContain("projects");
    expect(container?.querySelector("[data-testid='new-project']")?.textContent).toContain("New");
    expect(container?.querySelector("[data-testid='project-filters']")).toBeNull();
  });

  it("uses the English status and sort labels", async () => {
    projects = [row("p1", "Lotion", "REVIEW")];
    render(en);
    await waitFor(() => (container?.textContent ?? "").includes("Lotion"));
    expect(container?.querySelector("[data-testid='project-search']")?.getAttribute("placeholder")).toBe("Search projects...");
    const trigger = container?.querySelector("[data-testid='filter-status-trigger']") as HTMLButtonElement;
    trigger.click();
    const labels = [...(container?.querySelectorAll("[data-testid='filter-status-menu'] [role='option']") ?? [])].map((option) => option.textContent?.trim());
    expect(labels).toEqual(STATUS_EN);
    expect(container?.querySelector("[data-testid='filter-sort-trigger']")?.textContent).toContain("Newest first");
  });

  it("localizes the studio view-project link and keeps the header spacing when there is no project", () => {
    render(zh, <StudioPageHeader editing projectId="proj_lotion" />);
    const link = container?.querySelector("[data-testid='view-project']");
    expect(container?.querySelector("h1")?.textContent).toBe("工作室");
    expect(link?.tagName).toBe("A");
    expect(link?.getAttribute("href")).toBe("/projects/proj_lotion");
    expect(link?.textContent).toContain("查看项目");
    expect(link?.textContent).not.toContain("View project");
    expect(link?.textContent).not.toContain("→");
    expect(link?.querySelector("svg")).not.toBeNull();
    expect(container?.querySelector(".studio-page-lede")?.textContent).toBe("上传产品图，选风格，一键生成商品图");

    render(en, <StudioPageHeader editing projectId="proj_lotion" />);
    expect(container?.querySelector("h1")?.textContent).toBe("Studio");
    expect(container?.querySelector("[data-testid='view-project']")?.textContent).toContain("View project");
    expect(container?.querySelector("[data-testid='view-project']")?.textContent).not.toContain("→");

    render(zh, <StudioPageHeader editing={false} projectId={null} />);
    expect(container?.querySelector("h1")?.textContent).toBe("工作室");
    expect(container?.querySelector("[data-testid='view-project']")).toBeNull();
    expect(container?.querySelector(".studio-page-lede")?.textContent).toBe("上传产品图，选风格，一键生成商品图");
    expect(container?.querySelector(".studio-page-head-row")).not.toBeNull();

    render(zh, <StudioPageHeader editing={false} projectId="proj_draft" />);
    expect(container?.querySelector("h1")?.textContent).toBe("工作室");
    expect(container?.querySelector("[data-testid='view-project']")?.getAttribute("href")).toBe("/projects/proj_draft");
    expect(container?.querySelector("[data-testid='view-project']")?.textContent).toContain("查看项目");

    const css = readFileSync(path.join(ROOT, "src/components/studio/studio-page-header.css"), "utf8");
    expect(css).toContain("align-items: baseline");
    expect(css).toContain("column-gap: 16px");
    expect(css).toContain("min-height: 32px");
    expect(css).toContain("margin: 6px 0 0");
    expect(css).toContain("font-size: 24px");
    expect(css).toContain("font-weight: 700");
    expect(container?.querySelector("h1")?.textContent).not.toBe("新建项目");
    expect(container?.querySelector("h1")?.textContent).not.toBe("编辑项目");
  });

  it("localizes the project card delete and publish labels", async () => {
    render();
    await waitFor(() => (container?.textContent ?? "").includes("乳液"));
    const remove = container?.querySelector("button[aria-label='删除']");
    const publish = container?.querySelector("button[aria-label='发布']");
    expect(remove?.getAttribute("title")).toBe("删除");
    expect(publish?.getAttribute("title")).toBe("发布");
    expect(container?.querySelector("[aria-label='Delete']")).toBeNull();
    expect(container?.querySelector("[aria-label='Publish']")).toBeNull();
    expect(container?.querySelector("[title='Delete']")).toBeNull();
    expect(container?.querySelector("[title='Publish']")).toBeNull();
    expect(container?.textContent).not.toContain("重新生成");

    render(en);
    await waitFor(() => (container?.textContent ?? "").includes("Lotion") || (container?.textContent ?? "").includes("乳液"));
    expect(container?.querySelector("button[aria-label='Delete']")?.getAttribute("title")).toBe("Delete");
    expect(container?.querySelector("button[aria-label='Publish']")?.getAttribute("title")).toBe("Publish");
  });
});
