import { beforeEach, describe, expect, it, vi } from "vitest";
import { HERO_POLL_INTERVAL_MS, HERO_WAIT_BUDGET_MS } from "@/lib/generate/hero-wait";

const { authMock, dbMock, chargeMock, refundMock, getProviderMock, createPrediction, getPrediction } = vi.hoisted(() => {
  const createPrediction = vi.fn();
  const getPrediction = vi.fn();
  return {
    createPrediction,
    getPrediction,
    authMock: vi.fn(),
    chargeMock: vi.fn(),
    refundMock: vi.fn(),
    getProviderMock: vi.fn(() => ({ createPrediction, getPrediction })),
    dbMock: {
      imageProject: { findUnique: vi.fn(), update: vi.fn() },
      task: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn(), count: vi.fn(async () => 0) },
      productImage: { findUnique: vi.fn() },
      generatedImage: { create: vi.fn(), update: vi.fn(), findMany: vi.fn(), count: vi.fn(async () => 0) },
      brandPreset: { findUnique: vi.fn() },
      promptTemplate: { findUnique: vi.fn() },
    },
  };
});

vi.mock("@/lib/auth", () => ({ auth: authMock }));
vi.mock("@/lib/db", () => ({ db: dbMock }));
vi.mock("@/lib/creem/credits-runtime", () => ({
  chargeScreenedGeneration: chargeMock,
  refundGenerationDebit: refundMock,
  localPlanTier: vi.fn(async () => "FREE"),
}));
vi.mock("@/lib/ai/registry", () => ({ getProvider: getProviderMock }));
vi.mock("@/lib/s3", () => ({
  getSignedGetUrl: vi.fn(async () => "https://cdn.example/signed.jpg"),
  uploadBuffer: vi.fn(),
  hasS3Config: () => false,
}));
vi.mock("@/lib/reference-image", () => ({
  prepareReferenceImage: vi.fn(async (url: string) => url),
}));
vi.mock("@/lib/overlay-logo", () => ({
  overlayLogo: vi.fn(),
  fetchImageBuffer: vi.fn(),
}));
vi.mock("@/lib/server-t", () => ({ serverT: vi.fn(async (key: string) => key) }));

import { maxDuration, POST as generatePost } from "@/app/api/generate/route";

const fetchMock = vi.fn();
const STARTED = Date.parse("2026-12-06T12:00:00.000Z");
const engines = ["vega", "vega-lite"] as const;

function moderationResponse() {
  return new Response(JSON.stringify({ decision: "allow", id: "mod_hero", object: "moderation_result" }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

function post(body: Record<string, unknown>) {
  return new Request("http://localhost/api/generate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      prompt: "a red ceramic mug on an oak desk",
      numOutputs: 1,
      ...body,
    }),
  });
}

function failedUpdate(model: { mock: { calls: Array<[{ data?: { status?: string; errorMessage?: string } }]> } }) {
  return model.mock.calls.map((call) => call[0].data).find((data) => data?.status === "FAILED");
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useRealTimers();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("CREEM_MODERATION", "enforce");
  vi.stubEnv("CREEM_API_KEY", "creem_test_unit");
  vi.stubEnv("CREEM_TEST_MODE", "");
  fetchMock.mockResolvedValue(moderationResponse());
  authMock.mockResolvedValue({ user: { id: "user_1" } });
  chargeMock.mockResolvedValue({
    ok: true,
    tier: "PRO",
    balance: 99,
    allotmentConfigured: true,
    hold: {
      accountId: "cca_1",
      transactionId: "cct_hero",
      amount: 3,
      moderationId: "mod_hero",
      reference: "gen:hero",
      idempotencyKey: "debit:hero",
    },
  });
  refundMock.mockResolvedValue({ reversed: true });
  dbMock.imageProject.findUnique.mockResolvedValue({ id: "proj_1", userId: "user_1", status: "GENERATING" });
  dbMock.imageProject.update.mockResolvedValue({});
  dbMock.task.findFirst.mockResolvedValue(null);
  dbMock.task.create.mockResolvedValue({ id: "task_1" });
  dbMock.task.update.mockResolvedValue({});
  dbMock.task.count.mockResolvedValue(0);
  dbMock.productImage.findUnique.mockResolvedValue({
    id: "img_1",
    s3Key: null,
    originalUrl: "https://cdn.example/product.jpg",
  });
  dbMock.generatedImage.create.mockResolvedValue({ id: "gen_1" });
  dbMock.generatedImage.update.mockResolvedValue({});
  dbMock.generatedImage.count.mockResolvedValue(0);
  dbMock.generatedImage.findMany.mockResolvedValue([
    { id: "gen_1", url: "https://cdn.example/out.png" },
  ]);
  createPrediction.mockResolvedValue({ predictionId: "pred_1", status: "processing", outputs: [] });
  getPrediction.mockResolvedValue({ status: "processing", outputs: [] });
});

async function withFrozenClock<T>(run: () => Promise<T>): Promise<T> {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
  vi.setSystemTime(STARTED);
  try {
    return await run();
  } finally {
    vi.useRealTimers();
  }
}

describe("Vega hero polling", () => {
  it("keeps route maxDuration at 300s with the wait inside it", () => {
    expect(maxDuration).toBe(300);
    expect(HERO_WAIT_BUDGET_MS + 30_000).toBe(maxDuration * 1000);
  });

  it.each(engines)("waits out the pack budget for %s and refunds a still-processing timeout", async (engineType) => {
    const reads = HERO_WAIT_BUDGET_MS / HERO_POLL_INTERVAL_MS + 1;
    const { res, elapsed } = await withFrozenClock(async () => {
      const pending = generatePost(post({ engineType }));
      await vi.runAllTimersAsync();
      return { res: await pending, elapsed: Date.now() - STARTED };
    });
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.error).toBe("generation_failed");
    expect(json.message).toBe("prediction_timeout");
    expect(json.message).not.toBe("No output from provider");
    expect(json.creditsRefunded).toBe(true);
    expect(refundMock).toHaveBeenCalledWith(expect.objectContaining({ transactionId: "cct_hero" }));
    expect(getPrediction).toHaveBeenCalledTimes(reads);
    expect(getPrediction.mock.calls.length).toBeGreaterThan(31);
    expect(elapsed).toBe(HERO_WAIT_BUDGET_MS);
    expect(elapsed).toBeLessThan(maxDuration * 1000);
    expect(failedUpdate(dbMock.task.update)?.errorMessage).toBe("prediction_timeout");
    expect(failedUpdate(dbMock.generatedImage.update)?.errorMessage).toBe("prediction_timeout");
    expect(failedUpdate(dbMock.imageProject.update)?.errorMessage).toBe("prediction_timeout");
  });

  it.each(engines)("accepts a %s image that arrives after the old 30s window", async (engineType) => {
    let reads = 0;
    getPrediction.mockImplementation(async () => {
      reads += 1;
      if (reads < 40) return { status: "processing", outputs: [] };
      return {
        status: "succeeded",
        outputs: [{ url: "https://cdn.example/late.png", fileSize: 12, mimeType: "image/png", width: 1024, height: 1024 }],
      };
    });
    const res = await withFrozenClock(async () => {
      const pending = generatePost(post({ engineType }));
      await vi.runAllTimersAsync();
      return pending;
    });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.status).toBe("succeeded");
    expect(reads).toBe(40);
    expect(reads).toBeGreaterThan(31);
    expect(refundMock).not.toHaveBeenCalled();
    const stored = dbMock.generatedImage.update.mock.calls.find((call) => call[0].data?.status === "SUCCEEDED");
    expect(stored?.[0].data.url).toBe("https://cdn.example/late.png");
    expect(stored?.[0].data.errorMessage).toBeNull();
  });

  it.each(engines)("stores a %s image that is already present while the status is still processing", async (engineType) => {
    getPrediction.mockResolvedValue({
      status: "processing",
      outputs: [{ url: "https://cdn.example/already.png", fileSize: 9, mimeType: "image/png", width: 1024, height: 1024 }],
    });
    const res = await generatePost(post({ engineType }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.status).toBe("succeeded");
    expect(getPrediction).toHaveBeenCalledTimes(1);
    expect(refundMock).not.toHaveBeenCalled();
    const stored = dbMock.generatedImage.update.mock.calls.find((call) => call[0].data?.status === "SUCCEEDED");
    expect(stored?.[0].data.url).toBe("https://cdn.example/already.png");
  });

  it.each(engines)("keeps no-output for a finished %s result with nothing to extract, and still refunds", async (engineType) => {
    getPrediction.mockResolvedValue({ status: "failed", outputs: [], error: "no_output" });
    const res = await generatePost(post({ engineType }));
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.message).toBe("No output from provider");
    expect(json.message).not.toBe("prediction_timeout");
    expect(json.creditsRefunded).toBe(true);
    expect(refundMock).toHaveBeenCalledTimes(1);
    expect(getPrediction).toHaveBeenCalledTimes(1);
    expect(failedUpdate(dbMock.task.update)?.errorMessage).toBe("No output from provider");
  });

  it("keeps a provider error instead of calling it a missing image", async () => {
    getPrediction.mockResolvedValue({ status: "failed", outputs: [], error: "vega_failed" });
    const res = await generatePost(post({ engineType: "vega-lite" }));
    const json = await res.json();
    expect(json.message).toBe("vega_failed");
    expect(json.creditsRefunded).toBe(true);
    expect(refundMock).toHaveBeenCalledTimes(1);
  });

  it("does not lengthen the non-Vega hero poll", async () => {
    const res = await withFrozenClock(async () => {
      const pending = generatePost(post({ engineType: "flux" }));
      await vi.runAllTimersAsync();
      return pending;
    });
    const json = await res.json();
    expect(json.message).toBe("No output from provider");
    expect(getPrediction).toHaveBeenCalledTimes(31);
    expect(refundMock).toHaveBeenCalledTimes(1);
  });
});
