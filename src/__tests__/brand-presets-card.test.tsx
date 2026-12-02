import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const search = vi.hoisted(() => ({ value: "" }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(search.value),
}));

import { BrandPresetsCard } from "@/components/settings/brand-presets-card";

const labels = {
  title: "品牌",
  desc: "预设",
  noBrands: "还没有",
  noBrandsDesc: "创建一个",
  createBtn: "新建",
  editBtn: "编辑",
  deleteBtn: "删除",
  formTitle: "新建品牌",
  formDesc: "说明",
  formEditTitle: "编辑品牌",
  formEditDesc: "说明",
  namePlaceholder: "名称",
  logoLabel: "Logo",
  colorsLabel: "颜色",
  saveBtn: "保存",
  saving: "保存中",
};

describe("brand presets list refresh", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;
  let fetches = 0;

  beforeEach(() => {
    fetches = 0;
    search.value = "";
    window.location.hash = "";
    vi.stubGlobal("fetch", vi.fn(async () => {
      fetches += 1;
      return Response.json({ presets: [{ id: "preset_1", name: "测试 logo（可删）", logoUrl: null, colors: [], fonts: null }] });
    }));
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => { root?.unmount(); });
    container?.remove();
    vi.unstubAllGlobals();
  });

  function render() {
    act(() => {
      root?.render(<BrandPresetsCard userId="user_1" labels={labels} />);
    });
  }

  async function flush() {
    await act(async () => { await Promise.resolve(); });
    await act(async () => { await Promise.resolve(); });
  }

  it("refetches when the hash becomes #brand-presets and when returning from a project", async () => {
    render();
    await flush();
    expect(fetches).toBe(1);
    expect(container?.textContent).toContain("测试 logo（可删）");

    act(() => {
      window.location.hash = "#other";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await flush();
    expect(fetches).toBe(1);

    let hashEvents = 0;
    const countHash = () => { hashEvents += 1; };
    window.addEventListener("hashchange", countHash);
    act(() => {
      window.location.hash = "#brand-presets";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await flush();
    window.removeEventListener("hashchange", countHash);
    expect(hashEvents).toBeGreaterThan(0);
    expect(fetches).toBe(1 + hashEvents);

    const beforeRestore = fetches;
    const restored = new Event("pageshow");
    Object.defineProperty(restored, "persisted", { value: true });
    act(() => { window.dispatchEvent(restored); });
    await flush();
    expect(fetches).toBe(beforeRestore + 1);

    const beforeReturn = fetches;
    search.value = "return=%2Fprojects%2Fproj_lotion";
    render();
    await flush();
    expect(fetches).toBe(beforeReturn + 1);
  });
});
