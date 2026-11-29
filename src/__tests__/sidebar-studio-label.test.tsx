import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import zh from "../../messages/zh.json";
import en from "../../messages/en.json";
import { I18nProvider } from "@/components/i18n-provider";
import type { JsonMessage } from "@/lib/translate";

vi.mock("next-auth/react", () => ({
  useSession: () => ({ data: { user: { name: "商家", role: "operator", image: null } } }),
  signOut: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/studio",
  useSearchParams: () => new URLSearchParams("projectId=proj_lotion"),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

import { Sidebar } from "@/app/(dashboard)/Sidebar";

describe("sidebar studio label", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;

  beforeEach(() => {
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
  });

  function render(messages: JsonMessage) {
    act(() => {
      root?.render(
        <I18nProvider locale={messages === en ? "en" : "zh"} messages={messages}>
          <Sidebar />
        </I18nProvider>,
      );
    });
  }

  it("stays 工作室 on a studio URL that already has a project", () => {
    render(zh);
    const studio = container?.querySelector("a[href='/studio']");
    expect(studio?.textContent).toContain("工作室");
    expect(studio?.textContent).not.toContain("编辑项目");
    expect(studio?.textContent).not.toContain("新建项目");
    expect(container?.textContent).toContain("工作台");
    expect(container?.textContent).toContain("我的项目");
    expect(container?.textContent).not.toContain("控制台");
  });

  it("stays Studio in English when a project is open", () => {
    render(en);
    const studio = container?.querySelector("a[href='/studio']");
    expect(studio?.textContent).toContain("Studio");
    expect(studio?.textContent).not.toContain("Edit project");
    expect(studio?.textContent).not.toContain("New project");
    expect(container?.textContent).toContain("Dashboard");
  });
});
