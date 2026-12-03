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
