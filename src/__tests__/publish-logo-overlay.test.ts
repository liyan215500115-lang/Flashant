import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => vi.fn());
const publishToShopify = vi.hoisted(() => vi.fn());
const uploadBuffer = vi.hoisted(() => vi.fn());
const overlayLogo = vi.hoisted(() => vi.fn(async () => Buffer.from("logo-png")));
const generatedUpdate = vi.hoisted(() => vi.fn());
const subscriptionFind = vi.hoisted(() => vi.fn());
const db = vi.hoisted(() => ({
  imageProject: { findUnique: vi.fn(), update: vi.fn() },
  publishRecord: { create: vi.fn() },
  brandPreset: { findMany: vi.fn() },
  generatedImage: { update: generatedUpdate },
  subscription: { findUnique: subscriptionFind },
}));

vi.mock("@/lib/auth", () => ({ auth }));
vi.mock("@/lib/db", () => ({ db }));
vi.mock("@/lib/s3", () => ({
  getSignedGetUrl: vi.fn(async (key: string) => `https://signed.example/${key}`),
  uploadBuffer,
  hasS3Config: () => true,
}));
vi.mock("@/lib/platform/shopify", () => ({ publishToShopify }));
vi.mock("@/lib/platform/tiktok", () => ({ publishToTikTokShop: vi.fn() }));
vi.mock("@/lib/overlay-logo", () => ({
  overlayLogo,
  fetchImageBuffer: vi.fn(async () => Buffer.from("clean-png")),
}));

import { POST } from "@/app/api/publish/route";

beforeEach(() => {
  vi.clearAllMocks();
  process.env.S3_PUBLIC_URL = "https://cdn.flashant.test";
  auth.mockResolvedValue({ user: { id: "user_free" } });
  db.imageProject.update.mockResolvedValue({});
  db.publishRecord.create.mockResolvedValue({});
  publishToShopify.mockResolvedValue({ postId: "99", postUrl: "https://shop.example/p/99" });
  uploadBuffer.mockResolvedValue({
    publicUrl: "https://cdn.flashant.test/generated/logo-export/mark.png",
    s3Key: "generated/logo-export/mark.png",
  });
  db.brandPreset.findMany.mockResolvedValue([
    { id: "brand_1", logoUrl: "https://cdn.example/logo.png", name: "雾桐" },
  ]);
});

describe("publish logo overlay", () => {
  it("hands Shopify a new public object and does not replace the stored original", async () => {
    const stored = {
      id: "img_1",
      status: "SUCCEEDED",
      url: "https://cdn.flashant.test/generated/clean.png",
      s3Key: "generated/clean.png",
      createdAt: new Date("2026-11-20T00:00:00.000Z"),
    };
    db.imageProject.findUnique.mockResolvedValue({
      id: "proj_1",
      userId: "user_free",
      title: "乳液",
      brandPresetId: "brand_1",
      logoOverlay: { corner: "tl", size: "s", lightPad: true, brandPresetId: "brand_1", imageIds: ["img_1"] },
      generatedImages: [stored],
    });

    const res = await POST(new Request("https://flashant.test/api/publish", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        imageProjectId: "proj_1",
        generatedImageIds: ["img_1"],
        platforms: ["SHOPIFY"],
        overlay: true,
      }),
    }));
    expect(res.status).toBe(200);
    expect(overlayLogo).toHaveBeenCalled();
    expect(overlayLogo.mock.calls[0][2]).toMatchObject({ corner: "tl", size: "s", lightPad: true });
    expect(uploadBuffer.mock.calls[0][2]).toBe("generated/logo-export/");
    expect(publishToShopify.mock.calls[0][1].images[0].url).toBe(
      "https://cdn.flashant.test/generated/logo-export/mark.png",
    );
    expect(stored.url).toBe("https://cdn.flashant.test/generated/clean.png");
    expect(generatedUpdate).not.toHaveBeenCalled();
    expect(subscriptionFind).not.toHaveBeenCalled();
  });
});
