import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { AiEditLink, projectStudioHref } from "@/components/project/ai-edit-link";

/** A mounted client router is what makes next/link cancel the click. */
const CLIENT_ROUTER = {} as never;

describe("AI edit link", () => {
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

  it("is a native studio anchor whose click still navigates if client routing fails", () => {
    const projectId = "proj_lotion";
    expect(projectStudioHref(projectId)).toBe("/studio?projectId=proj_lotion");
    act(() => {
      root?.render(
        <AppRouterContext.Provider value={CLIENT_ROUTER}>
          <AiEditLink projectId={projectId}>
            AI 编辑
          </AiEditLink>
        </AppRouterContext.Provider>,
      );
    });
    const anchor = container?.querySelector("a");
    expect(anchor).not.toBeNull();
    expect(anchor?.getAttribute("href")).toBe("/studio?projectId=proj_lotion");
    expect(anchor?.textContent).toContain("AI 编辑");
    expect(anchor?.querySelector("button")).toBeNull();
    expect(container?.querySelector("button")).toBeNull();
    const event = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    act(() => {
      anchor?.dispatchEvent(event);
    });
    expect(event.defaultPrevented).toBe(false);
  });
});
