import { beforeEach, describe, expect, it, vi } from "vitest";

const { getProviderMock, createPrediction, getPrediction } = vi.hoisted(() => {
  const createPrediction = vi.fn();
  const getPrediction = vi.fn();
  return {
    createPrediction,
    getPrediction,
    getProviderMock: vi.fn((name?: string) => {
      if (name === "vega") throw new Error("vega not registered");
      return { createPrediction, getPrediction };
    }),
  };
});

vi.mock("@/lib/auth", () => ({ auth: vi.fn(async () => ({ user: { id: "user_1" } })) }));
vi.mock("@/lib/db", () => ({
  db: {
    imageProject: {
      findUnique: vi.fn(async () => ({ id: "proj_1", userId: "user_1" })),
      update: vi.fn(async () => ({})),
    },
    task: {
      findFirst: vi.fn(async () => null),
      create: vi.fn(async () => ({ id: "task_1" })),
      update: vi.fn(async () => ({})),
      count: vi.fn(async () => 0),
    },
    productImage: {
      findUnique: vi.fn(async () => ({
        id: "img_1",
        s3Key: null,
        originalUrl: "https://cdn.example/product.jpg",
      })),
    },
    generatedImage: {
      create: vi.fn(async () => ({ id: "gen_1" })),
      update: vi.fn(async () => ({})),
      findMany: vi.fn(async () => []),
      count: vi.fn(async () => 0),
    },
    brandPreset: { findUnique: vi.fn() },
    promptTemplate: { findUnique: vi.fn(async () => null) },
  },
}));
vi.mock("@/lib/creem/credits-runtime", () => ({
  chargeScreenedGeneration: vi.fn(async () => ({
    ok: true,
    tier: "PRO",
    balance: 90,
    allotmentConfigured: true,
    hold: {
      accountId: "cca_unit",
      transactionId: "cct_unit",
      amount: 1,
      moderationId: "mod_unit",
      reference: "gen:unit",
      idempotencyKey: "debit:unit",
    },
  })),
  refundGenerationDebit: vi.fn(async () => ({ reversed: true })),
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

import { generateDetailPack, POST as generatePost } from "@/app/api/generate/route";
import { chargeScreenedGeneration, refundGenerationDebit } from "@/lib/creem/credits-runtime";
import { resolveOutputSize } from "@/lib/generate/output-size";
import { PACK_BUDGET_MS } from "@/lib/generate/pack-timing";
import { db } from "@/lib/db";

const PRODUCT = "https://cdn.example/product.jpg";
const STYLE = "https://cdn.example/style-lock.jpg";
const RECOMMENDED = ["lifestyle", "in_use", "detail", "multi_angle", "flatlay", "color_variants"] as const;

function allowModeration() {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
    decision: "allow",
    id: "mod_unit",
    object: "moderation_result",
  }), { status: 200, headers: { "content-type": "application/json" } })));
}

function stubVegaEnv() {
  vi.stubEnv("TENCENT_MAAS_API_KEY", "unit-test-placeholder");
  vi.stubEnv("TENCENT_MAAS_BASE_URL", "https://maas.example.test");
  vi.stubEnv("TENCENT_MAAS_IMAGE_MODEL", "wand-vega-image-1.5-pro");
  vi.stubEnv("TENCENT_MAAS_LITE_IMAGE_MODEL", "wand-vega-image-lite");
}

function clearVegaEnv() {
  for (const key of [
    "TENCENT_MAAS_API_KEY",
    "TENCENT_MAAS_BASE_URL",
    "TENCENT_MAAS_IMAGE_MODEL",
    "TENCENT_MAAS_LITE_IMAGE_MODEL",
  ]) vi.stubEnv(key, "");
}

function post(body: unknown) {
  return new Request("http://localhost/api/generate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function recommendedPack() {
  return {
    imageProjectId: "proj_1",
    productImageId: "img_1",
    category: "fashion",
    baseStyle: "gold earrings",
    referenceImageUrl: STYLE,
    detailTypes: RECOMMENDED.map((key) => ({ key, prompt: `${key} shot` })),
  };
}

function providersRequested(): string[] {
  return getProviderMock.mock.calls.map((call) => String(call[0]));
}

beforeEach(() => {
  vi.clearAllMocks();
  clearVegaEnv();
  vi.stubEnv("CREEM_MODERATION", "enforce");
  vi.stubEnv("CREEM_API_KEY", "creem_test_unit");
  allowModeration();
  getProviderMock.mockImplementation((name?: string) => {
    if (name === "vega") throw new Error("vega not registered");
    return { createPrediction, getPrediction };
  });
  createPrediction.mockResolvedValue({
    predictionId: "pred_1",
    status: "succeeded",
    outputs: [{ url: "https://cdn.example/out.png" }],
  });
  getPrediction.mockResolvedValue({ status: "processing", outputs: [] });
});

describe("recommended pack Vega routing", () => {
  it("sends recommended pack shots to Vega when the Vega env names are set", async () => {
    stubVegaEnv();
    getProviderMock.mockImplementation(() => ({ createPrediction, getPrediction }));

    const res = await generatePost(post(recommendedPack()));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.completed).toBe(RECOMMENDED.length);

    expect(providersRequested()).toContain("vega");
    expect(providersRequested()).not.toContain("vega-lite");
    expect(providersRequested()).not.toContain("flux");
    expect(providersRequested()).not.toContain("openai");
    expect(providersRequested()).not.toContain("gpt-image");
    expect(providersRequested()).not.toContain("bria");
    const shotProviders = providersRequested();
    expect(shotProviders.length).toBeGreaterThan(0);
    expect(shotProviders.every((name) => name === "vega")).toBe(true);

    const rows = vi.mocked(db.generatedImage.create).mock.calls.map((call) => call[0].data);
    expect(rows).toHaveLength(RECOMMENDED.length);
    expect(rows.every((row: { aiProvider: string; modelVersion?: string }) => row.aiProvider === "vega")).toBe(true);
    expect(rows.every((row: { modelVersion?: string }) => row.modelVersion === "wand-vega-image-1.5-pro")).toBe(true);
    expect(rows.some((row: { modelVersion?: string }) => String(row.modelVersion).includes("unit-test-placeholder"))).toBe(false);
    expect(rows.some((row: { modelVersion?: string }) => row.modelVersion === "black-forest-labs/flux-2-pro")).toBe(false);

    const inputs = createPrediction.mock.calls.map((call) => call[0] as {
      productImageUrl: string;
      referenceImageUrl?: string;
      prompt: string;
    });
    expect(inputs).toHaveLength(RECOMMENDED.length);
    for (const input of inputs) {
      expect(input.productImageUrl).toBe(PRODUCT);
    }
    const detail = inputs.find((input) => input.prompt.includes("detail shot"));
    expect(detail?.referenceImageUrl).toBeUndefined();
    const portrait = "https://cdn.example/out.png";
    expect(inputs.find((input) => input.prompt.includes("lifestyle shot"))?.referenceImageUrl).toBe(STYLE);
    expect(inputs.find((input) => input.prompt.includes("in_use shot"))?.referenceImageUrl).toBe(portrait);
    expect(inputs.find((input) => input.prompt.includes("multi_angle shot"))?.referenceImageUrl).toBe(STYLE);
    expect(inputs.find((input) => input.prompt.includes("flatlay shot"))?.referenceImageUrl).toBe(STYLE);
    expect(inputs.find((input) => input.prompt.includes("color_variants shot"))?.referenceImageUrl).toBe(portrait);
  });

  it("fails clearly when Vega is missing or not registered and does not call another engine", async () => {
    const missing = await generatePost(post({
      ...recommendedPack(),
      detailTypes: [{ key: "lifestyle", prompt: "lifestyle shot" }],
    }));
    expect(missing.status).toBe(400);
    const missingJson = await missing.json();
    expect(missingJson.error).toBe("engine_unavailable");
    expect(missingJson.message).toContain("Vega 1.5 Pro");
    expect(missingJson.message).not.toMatch(/flux|openai|bria|gpt-image/i);
    expect(providersRequested().filter((name) => name !== "vega")).toEqual([]);
    expect(vi.mocked(db.generatedImage.create)).not.toHaveBeenCalled();
    expect(createPrediction).not.toHaveBeenCalled();

    vi.clearAllMocks();
    allowModeration();
    stubVegaEnv();
    const unregistered = await generatePost(post({
      ...recommendedPack(),
      detailTypes: [{ key: "in_use", prompt: "in_use shot" }],
    }));
    expect(unregistered.status).toBe(400);
    const unregisteredJson = await unregistered.json();
    expect(unregisteredJson.message).toContain("Vega 1.5 Pro");
    expect(providersRequested()).toContain("vega");
    expect(providersRequested()).not.toContain("flux");
    expect(providersRequested()).not.toContain("openai");
    expect(createPrediction).not.toHaveBeenCalled();
    expect(vi.mocked(db.generatedImage.create)).not.toHaveBeenCalled();
  });

  it("sends selling_points, compare, and size to Vega 1.5 Pro when it is registered", async () => {
    stubVegaEnv();
    const openaiCreate = vi.fn();
    const fluxCreate = vi.fn();
    getProviderMock.mockImplementation((name?: string) => {
      if (name === "vega") return { createPrediction, getPrediction, model: "wand-vega-image-1.5-pro" };
      if (name === "openai") return { createPrediction: openaiCreate, getPrediction };
      if (name === "flux") return { createPrediction: fluxCreate, getPrediction };
      throw new Error(`unexpected ${name}`);
    });

    const res = await generatePost(post({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      category: "electronics",
      detailTypes: [
        { key: "selling_points", prompt: "three feature callouts" },
        { key: "compare", prompt: "side by side" },
        { key: "size", prompt: "dimension chart" },
      ],
    }));
    expect(res.status).toBe(200);
    expect(createPrediction).toHaveBeenCalledTimes(3);
    expect(openaiCreate).not.toHaveBeenCalled();
    expect(fluxCreate).not.toHaveBeenCalled();
    const rows = vi.mocked(db.generatedImage.create).mock.calls.map((call) => call[0].data);
    expect(rows.map((row: { aiProvider: string }) => row.aiProvider)).toEqual(["vega", "vega", "vega"]);
    expect(rows.every((row: { modelVersion?: string }) => row.modelVersion === "wand-vega-image-1.5-pro")).toBe(true);
    expect(rows.some((row: { modelVersion?: string }) => row.modelVersion === "gpt-image-2")).toBe(false);
  });

  it("defaults a single-image request to Vega 1.5 Pro", async () => {
    stubVegaEnv();
    const vegaCreate = vi.fn(async () => ({
      predictionId: "vega_1",
      status: "succeeded",
      outputs: [{ url: "https://cdn.example/out.png" }],
    }));
    getProviderMock.mockImplementation((name?: string) => {
      if (name === "vega") return { createPrediction: vegaCreate, getPrediction, model: "wand-vega-image-1.5-pro" };
      throw new Error(`${name} must not run this single image`);
    });
    const res = await generatePost(post({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      prompt: "a red ceramic mug on an oak desk",
      numOutputs: 1,
    }));
    expect(res.status).toBe(200);
    expect(vegaCreate).toHaveBeenCalledTimes(1);
    expect(vi.mocked(db.task.create).mock.calls[0][0].data.engineType).toBe("vega");
    expect(providersRequested()).toEqual(["vega"]);
  });

  it("uses Vega Lite for a single image only when that engine is selected", async () => {
    stubVegaEnv();
    const liteCreate = vi.fn(async () => ({
      predictionId: "lite_1",
      status: "succeeded",
      outputs: [{ url: "https://cdn.example/lite.png" }],
    }));
    getProviderMock.mockImplementation((name?: string) => {
      if (name === "vega-lite") return { createPrediction: liteCreate, getPrediction, model: "wand-vega-image-lite" };
      throw new Error(`${name} must not run this single image`);
    });
    const res = await generatePost(post({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      prompt: "a red ceramic mug on an oak desk",
      numOutputs: 1,
      engineType: "vega-lite",
    }));
    expect(res.status).toBe(200);
    expect(liteCreate).toHaveBeenCalledTimes(1);
    expect(vi.mocked(db.task.create).mock.calls[0][0].data.engineType).toBe("vega-lite");
    expect(providersRequested()).toEqual(["vega-lite"]);
  });

  it("fails a single image clearly when the selected Vega variant is not registered", async () => {
    const pro = await generatePost(post({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      prompt: "a red ceramic mug on an oak desk",
      numOutputs: 1,
    }));
    expect(pro.status).toBe(400);
    const proJson = await pro.json();
    expect(proJson.error).toBe("engine_unavailable");
    expect(proJson.message).toContain("Vega 1.5 Pro");
    expect(proJson.message).not.toMatch(/flux|openai|bria|gpt-image/i);
    expect(createPrediction).not.toHaveBeenCalled();
    expect(providersRequested().filter((name) => name !== "vega")).toEqual([]);

    vi.clearAllMocks();
    allowModeration();
    getProviderMock.mockImplementation((name?: string) => {
      if (name === "vega-lite") throw new Error("lite not registered");
      return { createPrediction, getPrediction };
    });
    const lite = await generatePost(post({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      prompt: "a red ceramic mug on an oak desk",
      numOutputs: 1,
      engineType: "vega-lite",
    }));
    expect(lite.status).toBe(400);
    const liteJson = await lite.json();
    expect(liteJson.message).toContain("Vega Lite");
    expect(createPrediction).not.toHaveBeenCalled();
    expect(providersRequested()).toEqual(["vega-lite"]);
  });

  it("polls an in-flight Vega shot and refunds only that shot when it fails", async () => {
    stubVegaEnv();
    const vegaGet = vi.fn(async () => ({ status: "failed", outputs: [], error: "vega_failed" }));
    const fluxGet = vi.fn();
    getProviderMock.mockImplementation((name?: string) => ({
      createPrediction,
      getPrediction: name === "vega" ? vegaGet : fluxGet,
    }));
    createPrediction.mockResolvedValue({ predictionId: "task_vega", status: "processing", outputs: [] });

    const res = await generatePost(post({
      ...recommendedPack(),
      detailTypes: [{ key: "lifestyle", prompt: "lifestyle shot" }],
    }));
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(vegaGet).toHaveBeenCalledWith("task_vega");
    expect(fluxGet).not.toHaveBeenCalled();
    expect(json.failed[0].reason).toBe("vega_failed");
    expect(json.failed[0].creditsRefunded).toBe(true);
    expect(json.creditsCharged).toBe(0);
    expect(refundGenerationDebit).toHaveBeenCalledTimes(1);
    expect(vi.mocked(db.generatedImage.create).mock.calls[0][0].data).toMatchObject({
      aiProvider: "vega",
      modelVersion: "wand-vega-image-1.5-pro",
      status: "FAILED",
      errorMessage: "vega_failed",
    });
  });

  it("submits all six Vega shots before polling, and finishes them inside one pack budget", async () => {
    stubVegaEnv();
    const events: string[] = [];
    const shotMs = 90_000;
    let clock = 1_000_000;
    const seen = new Set<string>();
    createPrediction.mockImplementation(async () => {
      const id = `task_${createPrediction.mock.calls.length}`;
      events.push(`create:${id}`);
      return { predictionId: id, status: "processing", outputs: [] };
    });
    getPrediction.mockImplementation(async (id: string) => {
      events.push(`poll:${id}`);
      if (!seen.has(id)) {
        if (seen.size === 0) clock += shotMs;
        seen.add(id);
        return { status: "processing", outputs: [] };
      }
      return { status: "succeeded", outputs: [{ url: `https://cdn.example/${id}.png` }] };
    });
    getProviderMock.mockImplementation((name?: string) => {
      if (name === "vega") {
        return { createPrediction, getPrediction, model: "wand-vega-image-1.5-pro" };
      }
      return { createPrediction, getPrediction };
    });

    const res = await generateDetailPack({
      userId: "user_1",
      imageProjectId: "proj_1",
      productImageId: "img_1",
      category: "fashion",
      baseStyle: "gold earrings",
      referenceImageUrl: STYLE,
      detailTypes: RECOMMENDED.map((key) => ({ key, prompt: `${key} shot` })),
      now: () => clock,
      sleep: async () => {},
    });
    const json = await res.json();
    const firstPoll = events.findIndex((event) => event.startsWith("poll:"));
    // The fashion portrait anchor (lifestyle) is polled before later people shots
    // are created. Product-only shots are not held behind that face.
    expect(events[0]).toBe("create:task_1");
    expect(events[1]).toBe("poll:task_1");
    expect(firstPoll).toBe(1);
    expect(events.filter((event) => event.startsWith("create:"))).toHaveLength(RECOMMENDED.length);
    expect(json.completed).toBe(RECOMMENDED.length);
    expect(json.completed).toBeGreaterThan(3);
    for (const call of createPrediction.mock.calls) {
      expect((call[0] as { productImageUrl: string }).productImageUrl).toBe(PRODUCT);
    }
    const byPrompt = (needle: string) => createPrediction.mock.calls
      .map((call) => call[0] as { prompt: string; referenceImageUrl?: string })
      .find((input) => input.prompt.includes(needle));
    expect(byPrompt("lifestyle shot")?.referenceImageUrl).toBe(STYLE);
    expect(byPrompt("in_use shot")?.referenceImageUrl).toBe("https://cdn.example/task_1.png");
    expect(byPrompt("color_variants shot")?.referenceImageUrl).toBe("https://cdn.example/task_1.png");
    expect(byPrompt("multi_angle shot")?.referenceImageUrl).toBe(STYLE);
    expect(clock - 1_000_000).toBe(shotMs);
    expect(clock).toBeLessThan(1_000_000 + PACK_BUDGET_MS);
    expect(shotMs * 6).toBeGreaterThan(PACK_BUDGET_MS);
    const rows = vi.mocked(db.generatedImage.create).mock.calls.map((call) => call[0].data);
    expect(rows).toHaveLength(RECOMMENDED.length);
    expect(rows.every((row: { aiProvider: string; modelVersion: string }) =>
      row.aiProvider === "vega" && row.modelVersion === "wand-vega-image-1.5-pro"
    )).toBe(true);
    expect(JSON.stringify(rows)).not.toContain("unit-test-placeholder");
  });
});

describe("pack engine selection", () => {
  function vegaOnly() {
    getProviderMock.mockImplementation((name?: string) => {
      if (name === "vega") return { createPrediction, getPrediction, model: "wand-vega-image-1.5-pro" };
      throw new Error(`${name} must not run this pack`);
    });
  }

  it("runs a pack on Vega Lite when that engine is selected and charges 1 credit at either size", async () => {
    stubVegaEnv();
    const liteCreate = vi.fn(async () => ({
      predictionId: "lite_pack",
      status: "succeeded",
      outputs: [{ url: "https://cdn.example/lite.png" }],
    }));
    getProviderMock.mockImplementation((name?: string) => {
      if (name === "vega-lite") return { createPrediction: liteCreate, getPrediction, model: "wand-vega-image-lite" };
      throw new Error(`${name} must not run this pack`);
    });

    const small = await generatePost(post({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      outputSize: "1024",
      engineType: "vega-lite",
      detailTypes: [
        { key: "lifestyle", prompt: "lifestyle shot" },
        { key: "detail", prompt: "detail shot" },
      ],
    }));
    expect(small.status).toBe(200);
    const smallJson = await small.json();
    expect(smallJson.engine).toBe("vega-lite");
    expect(smallJson.modelVersion).toBe("wand-vega-image-lite");
    expect(liteCreate).toHaveBeenCalledTimes(2);
    expect(providersRequested().every((name) => name === "vega-lite")).toBe(true);
    const rows = vi.mocked(db.generatedImage.create).mock.calls.map((call) => call[0].data);
    expect(rows.every((row: { aiProvider: string; modelVersion?: string }) =>
      row.aiProvider === "vega-lite" && row.modelVersion === "wand-vega-image-lite"
    )).toBe(true);
    expect(JSON.stringify(rows)).not.toContain("unit-test-placeholder");
    for (const call of vi.mocked(chargeScreenedGeneration).mock.calls) {
      expect(call[0]).toMatchObject({ imageCount: 1, creditAmount: 1 });
    }

    liteCreate.mockClear();
    vi.mocked(chargeScreenedGeneration).mockClear();
    const large = await generatePost(post({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      outputSize: "2048",
      engineType: "vega-lite",
      detailTypes: [{ key: "detail", prompt: "detail shot" }],
    }));
    expect(large.status).toBe(200);
    expect(liteCreate).toHaveBeenCalledTimes(1);
    expect(vi.mocked(chargeScreenedGeneration).mock.calls[0][0]).toMatchObject({ imageCount: 1, creditAmount: 1 });
    expect(providersRequested().filter((name) => name !== "vega-lite")).toEqual([]);
  });

  it("keeps an omitted or retired pack engine on Vega 1.5 Pro and prices 1024 at 3 and 2048 at 6", async () => {
    stubVegaEnv();
    vegaOnly();

    const omitted = await generatePost(post({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      detailTypes: [{ key: "detail", prompt: "detail shot" }],
    }));
    expect(omitted.status).toBe(200);
    const omittedJson = await omitted.json();
    expect(omittedJson.engine).toBe("vega");
    expect(omittedJson.modelVersion).toBe("wand-vega-image-1.5-pro");
    expect(vi.mocked(chargeScreenedGeneration).mock.calls[0][0]).toMatchObject({ imageCount: 1, creditAmount: 3 });
    expect(providersRequested().every((name) => name === "vega")).toBe(true);

    vi.mocked(chargeScreenedGeneration).mockClear();
    const large = await generatePost(post({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      outputSize: "2048",
      engineType: "vega",
      detailTypes: [{ key: "detail", prompt: "detail shot" }],
    }));
    expect(large.status).toBe(200);
    expect(vi.mocked(chargeScreenedGeneration).mock.calls[0][0]).toMatchObject({ imageCount: 1, creditAmount: 6 });

    for (const retired of ["flux", "openai", "gpt-image", "bria"]) {
      vi.clearAllMocks();
      allowModeration();
      stubVegaEnv();
      vegaOnly();
      const res = await generatePost(post({
        imageProjectId: "proj_1",
        productImageId: "img_1",
        engineType: retired,
        detailTypes: [{ key: "lifestyle", prompt: "lifestyle shot" }],
      }));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.engine).toBe("vega");
      expect(providersRequested().every((name) => name === "vega")).toBe(true);
      expect(providersRequested()).not.toContain(retired);
      expect(vi.mocked(chargeScreenedGeneration).mock.calls[0][0]).toMatchObject({ imageCount: 1, creditAmount: 3 });
    }
  });

  it("refunds a failed Vega Lite pack shot and does not switch engines", async () => {
    stubVegaEnv();
    const liteGet = vi.fn(async () => ({ status: "failed", outputs: [], error: "No output from provider" }));
    getProviderMock.mockImplementation((name?: string) => {
      if (name === "vega-lite") return { createPrediction, getPrediction: liteGet, model: "wand-vega-image-lite" };
      throw new Error(`${name} must not run this pack`);
    });
    createPrediction.mockResolvedValue({ predictionId: "task_lite", status: "processing", outputs: [] });

    const res = await generatePost(post({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      engineType: "vega-lite",
      detailTypes: [{ key: "detail", prompt: "detail shot" }],
    }));
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(liteGet).toHaveBeenCalledWith("task_lite");
    expect(json.failed[0].reason).toBe("No output from provider");
    expect(json.failed[0].creditsRefunded).toBe(true);
    expect(json.creditsCharged).toBe(0);
    expect(vi.mocked(chargeScreenedGeneration).mock.calls[0][0]).toMatchObject({ imageCount: 1, creditAmount: 1 });
    expect(refundGenerationDebit).toHaveBeenCalledTimes(1);
    expect(providersRequested().every((name) => name === "vega-lite")).toBe(true);
    expect(vi.mocked(db.generatedImage.create).mock.calls[0][0].data).toMatchObject({
      aiProvider: "vega-lite",
      modelVersion: "wand-vega-image-lite",
      status: "FAILED",
    });
  });

  it("fails a Vega Lite pack clearly when that variant is not registered", async () => {
    getProviderMock.mockImplementation((name?: string) => {
      if (name === "vega-lite") throw new Error("lite not registered");
      return { createPrediction, getPrediction };
    });
    const res = await generatePost(post({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      engineType: "vega-lite",
      detailTypes: [{ key: "detail", prompt: "detail shot" }],
    }));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("engine_unavailable");
    expect(json.message).toContain("Vega Lite");
    expect(json.message).not.toMatch(/flux|openai|bria|gpt-image/i);
    expect(createPrediction).not.toHaveBeenCalled();
    expect(providersRequested()).toEqual(["vega-lite"]);
    expect(vi.mocked(chargeScreenedGeneration)).not.toHaveBeenCalled();
  });
});

describe("output size", () => {
  function pixels(call: unknown) {
    const input = call as { width?: number; height?: number };
    return { width: input.width, height: input.height };
  }

  it("keeps a Shopify single image on 1024 unless 2048 is selected", async () => {
    stubVegaEnv();
    const liteCreate = vi.fn(async () => ({
      predictionId: "lite_size",
      status: "succeeded",
      outputs: [{ url: "https://cdn.example/lite.png" }],
    }));
    getProviderMock.mockImplementation((name?: string) => {
      if (name === "vega-lite") return { createPrediction: liteCreate, getPrediction, model: "wand-vega-image-lite" };
      throw new Error(`${name} must not run this single image`);
    });

    const def = await generatePost(post({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      prompt: "a red ceramic mug",
      numOutputs: 1,
      engineType: "vega-lite",
      targetPlatform: "SHOPIFY",
    }));
    expect(def.status).toBe(200);
    expect(pixels(liteCreate.mock.calls[0][0])).toEqual({ width: 1024, height: 1024 });
    expect(vi.mocked(chargeScreenedGeneration).mock.calls[0][0]).toMatchObject({ imageCount: 1, creditAmount: 1 });

    liteCreate.mockClear();
    vi.mocked(chargeScreenedGeneration).mockClear();
    const large = await generatePost(post({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      prompt: "a red ceramic mug",
      numOutputs: 1,
      engineType: "vega-lite",
      targetPlatform: "SHOPIFY",
      outputSize: "2048",
    }));
    expect(large.status).toBe(200);
    expect(pixels(liteCreate.mock.calls[0][0])).toEqual({ width: 2048, height: 2048 });
    expect(vi.mocked(chargeScreenedGeneration).mock.calls[0][0]).toMatchObject({ imageCount: 1, creditAmount: 1 });
  });

  it("passes 2048 through Vega 1.5 Pro for a single image and ignores a 4k request", async () => {
    stubVegaEnv();
    const vegaCreate = vi.fn(async () => ({
      predictionId: "vega_size",
      status: "succeeded",
      outputs: [{ url: "https://cdn.example/out.png" }],
    }));
    getProviderMock.mockImplementation((name?: string) => {
      if (name === "vega") return { createPrediction: vegaCreate, getPrediction, model: "wand-vega-image-1.5-pro" };
      throw new Error(`${name} must not run this single image`);
    });

    const large = await generatePost(post({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      prompt: "a red ceramic mug",
      numOutputs: 1,
      engineType: "vega",
      outputSize: 2048,
    }));
    expect(large.status).toBe(200);
    expect(pixels(vegaCreate.mock.calls[0][0])).toEqual({ width: 2048, height: 2048 });
    expect(vi.mocked(chargeScreenedGeneration).mock.calls.at(-1)?.[0]).toMatchObject({ imageCount: 1, creditAmount: 6 });

    vegaCreate.mockClear();
    const rejected = await generatePost(post({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      prompt: "a red ceramic mug",
      numOutputs: 1,
      outputSize: "4k",
    }));
    expect(rejected.status).toBe(200);
    expect(pixels(vegaCreate.mock.calls[0][0])).toEqual({ width: 1024, height: 1024 });
    expect(vi.mocked(chargeScreenedGeneration).mock.calls.at(-1)?.[0]).toMatchObject({ imageCount: 1, creditAmount: 3 });
    expect(providersRequested().every((name) => name === "vega")).toBe(true);
  });

  it("fits vertical selling-points into the selected tier and leaves an unspecified pack on Vega 1.5 Pro", async () => {
    stubVegaEnv();
    getProviderMock.mockImplementation((name?: string) => {
      if (name === "vega") return { createPrediction, getPrediction, model: "wand-vega-image-1.5-pro" };
      throw new Error(`${name} must not run this pack`);
    });

    const small = await generatePost(post({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      detailTypes: [
        { key: "selling_points", prompt: "three feature callouts" },
        { key: "detail", prompt: "detail shot" },
      ],
    }));
    expect(small.status).toBe(200);
    const smallShots = createPrediction.mock.calls.map((call) => pixels(call[0]));
    const fitted = resolveOutputSize(undefined, "selling_points");
    expect(fitted.height).toBeGreaterThan(fitted.width);
    expect(Math.max(fitted.width, fitted.height)).toBeLessThanOrEqual(1024);
    expect(Math.max(fitted.width, fitted.height)).not.toBe(2886);
    expect(smallShots).toContainEqual({ width: fitted.width, height: fitted.height });
    expect(smallShots).toContainEqual({ width: 1024, height: 1024 });
    expect(providersRequested().every((name) => name === "vega")).toBe(true);
    for (const call of vi.mocked(chargeScreenedGeneration).mock.calls) {
      expect(call[0].imageCount).toBe(1);
      expect(call[0].creditAmount).toBe(3);
    }

    createPrediction.mockClear();
    vi.mocked(chargeScreenedGeneration).mockClear();
    const large = await generatePost(post({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      outputSize: "2048",
      detailTypes: [{ key: "selling_points", prompt: "three feature callouts" }],
    }));
    expect(large.status).toBe(200);
    const largeFit = resolveOutputSize("2048", "selling_points");
    expect(Math.max(largeFit.width, largeFit.height)).toBeLessThanOrEqual(2048);
    expect(Math.max(largeFit.width, largeFit.height)).toBe(2048);
    expect(largeFit.height).not.toBe(2886);
    expect(pixels(createPrediction.mock.calls[0][0])).toEqual({ width: largeFit.width, height: largeFit.height });
    expect(providersRequested().filter((name) => name !== "vega")).toEqual([]);
    expect(vi.mocked(chargeScreenedGeneration).mock.calls[0][0]).toMatchObject({ imageCount: 1, creditAmount: 6 });
  });
});
