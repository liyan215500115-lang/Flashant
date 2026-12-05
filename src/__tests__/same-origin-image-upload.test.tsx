import { act, type ComponentProps } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));

vi.mock("sonner", () => ({ toast }));

import nextConfig from "../../next.config";
import { ImageUploadZone } from "@/components/product/image-upload-zone";
import { ProfileEditCard } from "@/components/settings/profile-edit-card";
import { saveGeneratedImage, uploadImageBlob } from "@/lib/persist-project-image";
import { PRODUCT_UPLOAD_KIND } from "@/lib/upload-kind";

const ROOT = path.resolve(__dirname, "../..");

function sourceFiles(dir: string): string[] {
  const abs = path.join(ROOT, dir);
  const out: string[] = [];
  for (const entry of readdirSync(abs)) {
    const rel = path.join(dir, entry);
    const full = path.join(ROOT, rel);
    if (statSync(full).isDirectory()) out.push(...sourceFiles(rel));
    else if (/\.(ts|tsx)$/.test(entry)) out.push(rel);
  }
  return out;
}

function chooseFile(container: HTMLElement, file: File) {
  const input = container.querySelector('input[type="file"]') as HTMLInputElement;
  const files = {
    0: file,
    length: 1,
    item: (index: number) => (index === 0 ? file : null),
    *[Symbol.iterator]() {
      yield file;
    },
  } as unknown as FileList;
  Object.defineProperty(input, "files", { configurable: true, value: files });
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

const labels = {
  accountInfo: "账号信息",
  accountDesc: "当前登录账号的基本信息",
  email: "邮箱",
  username: "用户名",
  currentPassword: "当前密码",
  newPassword: "新密码",
  changeName: "修改",
  changePassword: "修改密码",
  saving: "保存中",
  saved: "已保存",
  namePlaceholder: "用户名",
  nameRequired: "必填",
  passwordRequired: "必填",
  passwordMinLength: "太短",
  wrongPassword: "错误",
  updateError: "失败",
  avatarHint: "点击上传 JPEG、PNG，最大 5MB",
};

function png(name = "bottle.png") {
  return new File([Uint8Array.from([1, 2, 3, 4])], name, { type: "image/png" });
}

function storedResponse() {
  return Response.json({
    publicUrl: "https://cdn.example/products/bottle.png",
    s3Key: "products/bottle.png",
  });
}

describe("same-origin image upload clients", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    toast.error.mockReset();
    toast.success.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function calls() {
    return fetchMock.mock.calls.map(([url, init]) => ({
      url: String(url),
      method: String(init?.method ?? "GET").toUpperCase(),
      body: init?.body as BodyInit | null | undefined,
      headers: init?.headers as Record<string, string> | undefined,
    }));
  }

  function expectNoBrowserPut() {
    for (const call of calls()) {
      expect(call.method).not.toBe("PUT");
      expect(call.url).not.toContain("r2.cloudflarestorage.com");
      expect(call.url).not.toContain("uploadUrl");
      expect(call.url.startsWith("/api/upload-url?")).toBe(false);
    }
  }

  it("posts the file to our API and refuses a publicUrl that has no object key", async () => {
    fetchMock.mockResolvedValueOnce(Response.json({
      publicUrl: "https://cdn.example/brand-logos/logo.png",
    }));
    await expect(uploadImageBlob(png(), "bottle.png")).rejects.toThrow("Upload failed");
    expect(calls()).toEqual([
      expect.objectContaining({ url: "/api/upload-url", method: "POST" }),
    ]);
    const form = calls()[0].body as FormData;
    expect(form).toBeInstanceOf(FormData);
    expect(form.get("kind")).toBe(PRODUCT_UPLOAD_KIND);
    expect(form.get("kind")).toBe("product");
    expect((form.get("file") as File).name).toBe("bottle.png");
    expect(calls()[0].headers).toBeUndefined();
    expectNoBrowserPut();
  });

  it("returns the products key from one same-origin POST", async () => {
    fetchMock.mockResolvedValueOnce(storedResponse());
    await expect(uploadImageBlob(png(), "bottle.png")).resolves.toEqual({
      publicUrl: "https://cdn.example/products/bottle.png",
      s3Key: "products/bottle.png",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expectNoBrowserPut();
  });

  it("saves a manual edit through the same POST and does not PUT the blob", async () => {
    fetchMock
      .mockResolvedValueOnce(storedResponse())
      .mockResolvedValueOnce(Response.json({ generatedImage: { id: "gen_1" } }));
    const blob = new Blob([Uint8Array.from([9, 8, 7])], { type: "image/png" });
    await saveGeneratedImage("proj_1", blob, {
      fileName: "image-text.png",
      productImageId: "img_src",
      promptUsed: "text-overlay",
    });

    expect(calls().map((call) => [call.method, call.url])).toEqual([
      ["POST", "/api/upload-url"],
      ["POST", "/api/products/proj_1/generated"],
    ]);
    const file = (calls()[0].body as FormData).get("file") as File;
    expect(file.name).toBe("image-text.png");
    expect(file.type).toBe("image/png");
    expect((calls()[0].body as FormData).get("kind")).toBe("product");
    expect(JSON.parse(String(calls()[1].body))).toMatchObject({
      s3Key: "products/bottle.png",
      url: "https://cdn.example/products/bottle.png",
      fileName: "image-text.png",
      promptUsed: "text-overlay",
      productImageId: "img_src",
    });
    expectNoBrowserPut();
  });
});

describe("product and accessory upload zone", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    toast.error.mockReset();
    vi.stubGlobal("fetch", fetchMock);
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => { root?.unmount(); });
    container?.remove();
    vi.unstubAllGlobals();
  });

  function render(extra: Partial<ComponentProps<typeof ImageUploadZone>> = {}) {
    const onImageChange = extra.onImageChange ?? vi.fn();
    act(() => {
      root?.render(
        <ImageUploadZone
          projectId="proj_1"
          currentImage={null}
          onImageChange={onImageChange}
          {...extra}
        />
      );
    });
    return onImageChange;
  }

  async function pick(file: File) {
    await act(async () => {
      chooseFile(container!, file);
      await Promise.resolve();
      await Promise.resolve();
    });
  }

  it("posts a product photo and links the returned object key", async () => {
    const onImageChange = render();
    fetchMock
      .mockResolvedValueOnce(storedResponse())
      .mockResolvedValueOnce(Response.json({
        productImage: {
          id: "img_1",
          originalUrl: "https://signed.example/bottle.png",
          fileName: "bottle.png",
          mimeType: "image/png",
        },
      }));

    await pick(png());

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toBe("/api/upload-url");
    expect(fetchMock.mock.calls[0][1].method).toBe("POST");
    expect((fetchMock.mock.calls[0][1].body as FormData).get("kind")).toBe("product");
    expect(JSON.parse(String(fetchMock.mock.calls[1][1].body))).toMatchObject({
      s3Key: "products/bottle.png",
      originalUrl: "https://cdn.example/products/bottle.png",
      fileName: "bottle.png",
    });
    expect(fetchMock.mock.calls[1][0]).toBe("/api/products/proj_1/images");
    expect(onImageChange).toHaveBeenCalledWith(expect.objectContaining({
      id: "img_1",
      originalUrl: "https://signed.example/bottle.png",
    }));
    for (const [url, init] of fetchMock.mock.calls) {
      expect(String(init?.method ?? "GET")).not.toBe("PUT");
      expect(String(url)).not.toContain("r2.cloudflarestorage.com");
    }
  });

  it("posts an accessory photo on the same path and leaves the main image callback unused", async () => {
    const onImageChange = vi.fn();
    const onAccessoryUpload = vi.fn();
    render({
      currentImage: {
        id: "main",
        originalUrl: "https://cdn.example/original.png",
        fileName: "original.png",
        mimeType: "image/png",
      },
      onImageChange,
      onAccessoryUpload,
    });
    fetchMock
      .mockResolvedValueOnce(storedResponse())
      .mockResolvedValueOnce(Response.json({
        productImage: {
          id: "acc_1",
          originalUrl: "https://signed.example/gift.png",
          fileName: "gift.png",
          mimeType: "image/png",
        },
      }));

    await pick(png("gift.png"));

    expect((fetchMock.mock.calls[0][1].body as FormData).get("kind")).toBe("product");
    expect(fetchMock.mock.calls[0][1].method).toBe("POST");
    expect(onAccessoryUpload).toHaveBeenCalledWith(expect.objectContaining({ id: "acc_1" }));
    expect(onImageChange).not.toHaveBeenCalled();
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(false);
  });

  it("does not call the network when the product file is over 20MB", async () => {
    const onImageChange = render();
    const file = png("huge.png");
    Object.defineProperty(file, "size", { value: 20 * 1024 * 1024 + 1 });
    await pick(file);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(onImageChange).not.toHaveBeenCalled();
    expect(container?.textContent).toContain("20MB");
  });
});

describe("avatar upload", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    toast.error.mockReset();
    toast.success.mockReset();
    vi.stubGlobal("fetch", fetchMock);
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
      root?.render(
        <ProfileEditCard
          email="215500115@qq.com"
          currentName="李颜"
          currentImage={null}
          labels={labels}
        />
      );
    });
  }

  it("posts the avatar and saves the returned public URL on the profile", async () => {
    render();
    fetchMock
      .mockResolvedValueOnce(storedResponse())
      .mockResolvedValueOnce(Response.json({
        user: { image: "https://cdn.example/products/bottle.png" },
      }));

    await act(async () => {
      chooseFile(container!, png("avatar.png"));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/upload-url");
    expect(fetchMock.mock.calls[0][1].method).toBe("POST");
    const form = fetchMock.mock.calls[0][1].body as FormData;
    expect(form.get("kind")).toBe("product");
    expect((form.get("file") as File).name).toBe("avatar.png");
    expect(JSON.parse(String(fetchMock.mock.calls[1][1].body))).toEqual({
      image: "https://cdn.example/products/bottle.png",
    });
    expect(fetchMock.mock.calls[1][0]).toBe("/api/user/profile");
    expect(fetchMock.mock.calls[1][1].method).toBe("PATCH");
    expect(fetchMock.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(false);
    expect(String(fetchMock.mock.calls[0][0])).not.toContain("?");
    expect(container?.querySelector("img")?.getAttribute("src")).toBe(
      "https://cdn.example/products/bottle.png"
    );
  });

  it("does not upload an avatar over 5MB", async () => {
    render();
    const file = png("big.png");
    Object.defineProperty(file, "size", { value: 5 * 1024 * 1024 + 1 });
    await act(async () => {
      chooseFile(container!, file);
    });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(toast.error).toHaveBeenCalled();
    expect(container?.querySelector("img")).toBeNull();
  });
});

describe("proxy body buffer", () => {
  it("accepts a 20MB product post that the default 10MB proxy buffer would truncate", () => {
    if (typeof nextConfig === "function") {
      throw new Error("next.config default export should be an object");
    }
    expect(nextConfig.experimental?.proxyClientMaxBodySize).toBe("22mb");
  });
});

describe("no browser presigned PUT remains in client upload code", () => {
  it("keeps uploadUrl and PUT-to-bucket out of components and the shared upload helper", () => {
    const checked = [
      ...sourceFiles("src/components"),
      "src/lib/persist-project-image.ts",
    ];
    const hits = checked.filter((rel) => {
      const text = readFileSync(path.join(ROOT, rel), "utf8");
      return text.includes("uploadUrl") || text.includes("r2.cloudflarestorage.com");
    });
    expect(hits).toEqual([]);

    for (const rel of [
      "src/components/product/image-upload-zone.tsx",
      "src/components/settings/profile-edit-card.tsx",
      "src/lib/persist-project-image.ts",
    ]) {
      const text = readFileSync(path.join(ROOT, rel), "utf8");
      expect(text).not.toMatch(/method:\s*["']PUT["']/);
      expect(text).toContain("uploadImageBlob");
    }
  });
});
