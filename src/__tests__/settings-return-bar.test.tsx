import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import zh from "../../messages/zh.json";
import { I18nProvider } from "@/components/i18n-provider";

const search = vi.hoisted(() => ({ value: "" }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search.value),
}));

import { SettingsReturnBar } from "@/components/settings/settings-return-bar";

describe("settings return bar", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;

  beforeEach(() => {
    search.value = "return=/projects/proj_lotion";
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ project: { title: "乳液" } })));
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => { root?.unmount(); });
    container?.remove();
    vi.unstubAllGlobals();
  });

  it("shows the project name and a link back that opens the overlay panel", async () => {
    act(() => {
      root?.render(
        <I18nProvider locale="zh" messages={zh}>
          <SettingsReturnBar />
        </I18nProvider>,
      );
    });
    for (let attempt = 0; attempt < 20; attempt += 1) {
      if ((container?.textContent ?? "").includes("乳液")) break;
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 20)); });
    }
    expect(container?.textContent).toContain("上传 logo 后，返回「乳液」继续叠。");
    const link = container?.querySelector("[data-testid='settings-return-link']") as HTMLAnchorElement;
    expect(link.tagName).toBe("A");
    expect(link.getAttribute("href")).toBe("/projects/proj_lotion?overlay=open");
    expect(link.textContent).toBe("返回项目");
  });
});
