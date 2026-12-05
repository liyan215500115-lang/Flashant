import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => vi.fn());
const uploadBuffer = vi.hoisted(() => vi.fn());
const saveFileLocally = vi.hoisted(() => vi.fn());
const createUploadUrl = vi.hoisted(() => vi.fn());
const hasS3 = vi.hoisted(() => ({ value: true }));
const create = vi.hoisted(() => vi.fn());
const update = vi.hoisted(() => vi.fn());
const findUnique = vi.hoisted(() => vi.fn());

vi.mock("@/lib/auth", () => ({ auth }));
vi.mock("@/lib/server-t", () => ({ serverT: vi.fn(async (key: string) => key) }));
vi.mock("@/lib/s3", () => ({
  hasS3Config: () => hasS3.value,
  uploadBuffer,
  saveFileLocally,
  createUploadUrl,
}));
vi.mock("@/lib/db", () => ({
  db: {
    brandPreset: { create, update, findUnique, findMany: vi.fn() },
  },
}));

import { POST as uploadPost } from "@/app/api/upload-url/route";
import { POST as createPreset } from "@/app/api/brand-presets/route";
import { PUT as updatePreset } from "@/app/api/brand-presets/[id]/route";

function logoFile() {
  return new File([Uint8Array.from([1, 2, 3, 4])], "logo.png", { type: "image/png" });
}

function formRequest(fields: Record<string, string | File>) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return { formData: async () => form } as Request;
}

beforeEach(() => {
  vi.clearAllMocks();
  hasS3.value = true;
  auth.mockResolvedValue({ user: { id: "user_1" } });
  uploadBuffer.mockResolvedValue({
    s3Key: "brand-logos/logo.png",
    publicUrl: "https://cdn.example/brand-logos/logo.png",
  });
  saveFileLocally.mockResolvedValue({ s3Key: "/uploads/logo.png", publicUrl: "/uploads/logo.png" });
  create.mockResolvedValue({ id: "preset_1", name: "测试 logo（可删）", logoUrl: "https://cdn.example/brand-logos/logo.png" });
  update.mockResolvedValue({ id: "preset_1", logoUrl: "https://cdn.example/brand-logos/logo.png" });
  findUnique.mockResolvedValue({ id: "preset_1", userId: "user_1" });
});

describe("same-origin logo upload", () => {
  it("uploads with uploadBuffer and returns only publicUrl when S3 is configured", async () => {
    const res = await uploadPost(formRequest({ file: logoFile() }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ publicUrl: "https://cdn.example/brand-logos/logo.png" });
    expect(Object.keys(body)).toEqual(["publicUrl"]);
    expect(uploadBuffer).toHaveBeenCalledTimes(1);
    expect(uploadBuffer.mock.calls[0][1]).toBe("image/png");
    expect(uploadBuffer.mock.calls[0][2]).toBe("brand-logos/");
    expect(saveFileLocally).not.toHaveBeenCalled();
  });

  it("keeps the local save path when S3 is not configured", async () => {
    hasS3.value = false;
    const res = await uploadPost(formRequest({ file: logoFile() }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ s3Key: "/uploads/logo.png", publicUrl: "/uploads/logo.png" });
    expect(saveFileLocally).toHaveBeenCalledTimes(1);
    expect(uploadBuffer).not.toHaveBeenCalled();
  });

  it("stores a brand preset logo with uploadBuffer instead of a local write", async () => {
    const res = await createPreset(formRequest({
      name: "测试 logo（可删）",
      logo: logoFile(),
    }));
    expect(res.status).toBe(201);
    expect(uploadBuffer).toHaveBeenCalledTimes(1);
    expect(uploadBuffer.mock.calls[0][2]).toBe("brand-logos/");
    expect(saveFileLocally).not.toHaveBeenCalled();
    expect(create.mock.calls[0][0].data.logoUrl).toBe("https://cdn.example/brand-logos/logo.png");
  });

  it("keeps an explicit logo kind on the publicUrl-only response", async () => {
    const res = await uploadPost(formRequest({ file: logoFile(), kind: "logo" }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ publicUrl: "https://cdn.example/brand-logos/logo.png" });
    expect(body.uploadUrl).toBeUndefined();
    expect(uploadBuffer.mock.calls[0][2]).toBe("brand-logos/");
    expect(createUploadUrl).not.toHaveBeenCalled();
  });

  it("stores a replacement logo file with uploadBuffer on preset update", async () => {
    const res = await updatePreset(formRequest({
      logo: logoFile(),
    }), {
      params: Promise.resolve({ id: "preset_1" }),
    });
    expect(res.status).toBe(200);
    expect(uploadBuffer).toHaveBeenCalledTimes(1);
    expect(saveFileLocally).not.toHaveBeenCalled();
    expect(update.mock.calls[0][0].data.logoUrl).toBe("https://cdn.example/brand-logos/logo.png");
  });
});

describe("same-origin product, accessory, and avatar upload", () => {
  const previousPrefix = process.env.S3_UPLOAD_PREFIX;

  function restorePrefix() {
    if (previousPrefix === undefined) delete process.env.S3_UPLOAD_PREFIX;
    else process.env.S3_UPLOAD_PREFIX = previousPrefix;
  }

  beforeEach(() => {
    delete process.env.S3_UPLOAD_PREFIX;
    uploadBuffer.mockResolvedValue({
      s3Key: "products/abc.png",
      publicUrl: "https://cdn.example/products/abc.png",
    });
  });

  afterEach(() => {
    restorePrefix();
  });

  it("writes the file with uploadBuffer under products/ and returns the object key", async () => {
    const res = await uploadPost(formRequest({ file: logoFile(), kind: "product" }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      publicUrl: "https://cdn.example/products/abc.png",
      s3Key: "products/abc.png",
    });
    expect(body.uploadUrl).toBeUndefined();
    expect(uploadBuffer).toHaveBeenCalledTimes(1);
    expect(uploadBuffer.mock.calls[0][0]).toBeInstanceOf(Buffer);
    expect(uploadBuffer.mock.calls[0][1]).toBe("image/png");
    expect(uploadBuffer.mock.calls[0][2]).toBe("products/");
    expect(createUploadUrl).not.toHaveBeenCalled();
    expect(saveFileLocally).not.toHaveBeenCalled();
  });

  it("uses S3_UPLOAD_PREFIX when it is set, and does not invent an avatars prefix", async () => {
    process.env.S3_UPLOAD_PREFIX = "tenant/products/";
    uploadBuffer.mockResolvedValue({
      s3Key: "tenant/products/abc.png",
      publicUrl: "https://cdn.example/tenant/products/abc.png",
    });
    const res = await uploadPost(formRequest({ file: logoFile(), kind: "product" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      publicUrl: "https://cdn.example/tenant/products/abc.png",
      s3Key: "tenant/products/abc.png",
    });
    expect(uploadBuffer.mock.calls[0][2]).toBe("tenant/products/");
    expect(String(uploadBuffer.mock.calls[0][2])).not.toContain("avatars/");
  });

  it("accepts jpeg and webp and rejects a kind or mime outside the upload path", async () => {
    const jpeg = new File([Uint8Array.from([1])], "photo.jpg", { type: "image/jpg" });
    const jpegRes = await uploadPost(formRequest({ file: jpeg, kind: "product" }));
    expect(jpegRes.status).toBe(200);
    expect(uploadBuffer.mock.calls[0][1]).toBe("image/jpeg");

    uploadBuffer.mockClear();
    const webp = new File([Uint8Array.from([1])], "photo.webp", { type: "image/webp" });
    const webpRes = await uploadPost(formRequest({ file: webp, kind: "product" }));
    expect(webpRes.status).toBe(200);
    expect(uploadBuffer.mock.calls[0][1]).toBe("image/webp");

    uploadBuffer.mockClear();
    const gif = new File([Uint8Array.from([1])], "anim.gif", { type: "image/gif" });
    const gifRes = await uploadPost(formRequest({ file: gif, kind: "product" }));
    expect(gifRes.status).toBe(400);
    expect(uploadBuffer).not.toHaveBeenCalled();

    const kindRes = await uploadPost(formRequest({ file: logoFile(), kind: "avatars" }));
    expect(kindRes.status).toBe(400);
    expect(uploadBuffer).not.toHaveBeenCalled();
    expect(createUploadUrl).not.toHaveBeenCalled();
  });

  it("keeps local product uploads on saveFileLocally and still returns s3Key", async () => {
    hasS3.value = false;
    const res = await uploadPost(formRequest({ file: logoFile(), kind: "product" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ s3Key: "/uploads/logo.png", publicUrl: "/uploads/logo.png" });
    expect(saveFileLocally).toHaveBeenCalledTimes(1);
    expect(uploadBuffer).not.toHaveBeenCalled();
    expect(createUploadUrl).not.toHaveBeenCalled();
  });
});
