import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  authMock,
  dbMock,
  chargeMock,
  createPrediction,
  uploadBuffer,
  overlayLogo,
} = vi.hoisted(() => ({
  authMock: vi.fn(),
  chargeMock: vi.fn(),
  createPrediction: vi.fn(),
  uploadBuffer: vi.fn(),
  overlayLogo: vi.fn(),
  dbMock: {
    imageProject: { findUnique: vi.fn(), update: vi.fn() },
    task: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), count: vi.fn(async () => 0) },
    productImage: { findUnique: vi.fn() },
    generatedImage: { create: vi.fn(), update: vi.fn(), findMany: vi.fn(), count: vi.fn(async () => 0) },
    brandPreset: { findUnique: vi.fn() },
    promptTemplate: { findUnique: vi.fn() },
  },
}));

vi.mock("@/lib/auth", () => ({ auth: authMock }));
vi.mock("@/lib/db", () => ({ db: dbMock }));
vi.mock("@/lib/creem/credits-runtime", () => ({
  chargeScreenedGeneration: chargeMock,
  refundGenerationDebit: vi.fn(),
  localPlanTier: vi.fn(async () => "PRO"),
}));
vi.mock("@/lib/ai/registry", () => ({
  getProvider: vi.fn(() => ({ createPrediction, getPrediction: vi.fn() })),
}));
vi.mock("@/lib/s3", () => ({
  getSignedGetUrl: vi.fn(async () => "https://cdn.example/signed.jpg"),
  uploadBuffer,
  hasS3Config: () => true,
}));
vi.mock("@/lib/reference-image", () => ({
  prepareReferenceImage: vi.fn(async (url: string) => url),
}));
vi.mock("@/lib/overlay-logo", () => ({
  overlayLogo,
  fetchImageBuffer: vi.fn(async () => Buffer.from("clean-bytes")),
}));
vi.mock("@/lib/server-t", () => ({ serverT: vi.fn(async (key: string) => key) }));

import { POST as generatePost } from "@/app/api/generate/route";

const LOGO_URL = "https://cdn.example/brand-logo.png";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
    decision: "allow",
    id: "mod_1",
    object: "moderation_result",
  }), { status: 200, headers: { "content-type": "application/json" } })));
  vi.stubEnv("CREEM_MODERATION", "enforce");
  vi.stubEnv("CREEM_API_KEY", "creem_test_unit");
  authMock.mockResolvedValue({ user: { id: "user_1" } });
  chargeMock.mockResolvedValue({
    ok: true,
    tier: "PRO",
    balance: 10,
    allotmentConfigured: true,
    hold: {
      accountId: "cca_1",
      transactionId: "cct_1",
      amount: 1,
      moderationId: "mod_1",
      reference: "gen:1",
      idempotencyKey: "debit:1",
    },
  });
  dbMock.imageProject.findUnique.mockResolvedValue({ id: "proj_1", userId: "user_1" });
  dbMock.imageProject.update.mockResolvedValue({});
  dbMock.task.findFirst.mockResolvedValue(null);
  dbMock.task.create.mockResolvedValue({ id: "task_1" });
  dbMock.task.update.mockResolvedValue({});
  dbMock.productImage.findUnique.mockResolvedValue({
    id: "img_1",
    s3Key: null,
    originalUrl: "https://cdn.example/product.jpg",
  });
  dbMock.generatedImage.create.mockResolvedValue({ id: "gen_1" });
  dbMock.generatedImage.update.mockResolvedValue({});
  dbMock.generatedImage.findMany.mockResolvedValue([
    { id: "gen_1", url: "https://cdn.example/stored-clean.png" },
  ]);
  dbMock.brandPreset.findUnique.mockResolvedValue({
    id: "brand_1",
    userId: "user_1",
    name: "雾桐",
    colors: ["#112233"],
    logoUrl: LOGO_URL,
  });
  uploadBuffer.mockResolvedValue({
    publicUrl: "https://cdn.example/stored-clean.png",
    s3Key: "generated/stored-clean.png",
  });
  createPrediction.mockResolvedValue({
    predictionId: "pred_1",
    status: "succeeded",
    outputs: [{ url: "https://cdn.example/provider.png", fileSize: 10, mimeType: "image/png", width: 1024, height: 1024 }],
  });
});

describe("generate path logo writeback", () => {
  it("stores the clean file and does not composite a logo onto it", async () => {
    const res = await generatePost(new Request("http://localhost/api/generate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        imageProjectId: "proj_1",
        productImageId: "img_1",
        brandPresetId: "brand_1",
        prompt: "a frosted bottle on stone",
        numOutputs: 1,
        engineType: "flux",
      }),
    }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.url).toBe("https://cdn.example/stored-clean.png");
    expect(overlayLogo).not.toHaveBeenCalled();
    expect(uploadBuffer).toHaveBeenCalledTimes(1);
    expect(uploadBuffer.mock.calls[0][0].equals(Buffer.from("clean-bytes"))).toBe(true);

    const storedUrls = dbMock.generatedImage.update.mock.calls
      .map((call) => call[0]?.data?.url)
      .filter(Boolean);
    expect(storedUrls).toContain("https://cdn.example/provider.png");
    expect(storedUrls).toContain("https://cdn.example/stored-clean.png");
    expect(storedUrls.every((url: string) => !url.includes("logo"))).toBe(true);

    const prompt = createPrediction.mock.calls[0][0].prompt as string;
    expect(prompt).toContain("#112233");
    expect(prompt).not.toContain(LOGO_URL);
  });
});
