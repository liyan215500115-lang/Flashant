import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => vi.fn());
const overlayLogo = vi.hoisted(() => vi.fn(async () => Buffer.from("OVERLAID")));
const fetchImageBuffer = vi.hoisted(() => vi.fn(async () => Buffer.from("clean-file")));
const generatedUpdate = vi.hoisted(() => vi.fn());
const subscriptionFind = vi.hoisted(() => vi.fn());
const db = vi.hoisted(() => ({
  imageProject: { findUnique: vi.fn() },
  brandPreset: { findMany: vi.fn() },
  generatedImage: { update: generatedUpdate },
  subscription: { findUnique: subscriptionFind },
}));

vi.mock("@/lib/auth", () => ({ auth }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/lib/s3", () => ({
  getSignedGetUrl: vi.fn(async (key: string) => `https://signed.example/${key}`),
}));
vi.mock("@/lib/overlay-logo", () => ({ overlayLogo, fetchImageBuffer }));

import { POST } from "@/app/api/products/[id]/logo-export/route";

function post(body: unknown) {
  return POST(new Request("https://flashant.test/api/products/proj_1/logo-export", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }), { params: Promise.resolve({ id: "proj_1" }) });
}

beforeEach(() => {
  vi.clearAllMocks();
  auth.mockResolvedValue({ user: { id: "user_free" } });
  db.imageProject.findUnique.mockResolvedValue({
    id: "proj_1",
    userId: "user_free",
    brandPresetId: "brand_1",
    logoOverlay: { corner: "br", size: "m", lightPad: false, imageIds: ["gen_1"], lastExportChoice: null, brandPresetId: "brand_1" },
    productImages: [],
    generatedImages: [{
      id: "gen_1",
      status: "SUCCEEDED",
      url: "https://cdn.example/clean.png",
      s3Key: "generated/clean.png",
      createdAt: new Date("2026-11-20T00:00:00.000Z"),
    }],
  });
  db.brandPreset.findMany.mockResolvedValue([
    { id: "brand_1", userId: "user_free", name: "雾桐", logoUrl: "https://cdn.example/logo.png" },
  ]);
});

describe("logo export route", () => {
  it("lets a FREE account composite at export time without rewriting the stored image", async () => {
    const res = await post({ choice: "logo", imageIds: ["gen_1"] });
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("OVERLAID");
    expect(overlayLogo).toHaveBeenCalledTimes(1);
    expect(overlayLogo.mock.calls[0][2]).toMatchObject({ corner: "br", size: "m", lightPad: false });
    expect(generatedUpdate).not.toHaveBeenCalled();
    expect(subscriptionFind).not.toHaveBeenCalled();
  });

  it("packs both folders and still does not write over the original", async () => {
    const res = await post({ choice: "both", imageIds: ["gen_1"] });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/zip");
    const bytes = Buffer.from(await res.arrayBuffer());
    expect(bytes.includes(Buffer.from("原文件/"))).toBe(true);
    expect(bytes.includes(Buffer.from("带logo/"))).toBe(true);
    expect(generatedUpdate).not.toHaveBeenCalled();
    expect(subscriptionFind).not.toHaveBeenCalled();
  });
});
