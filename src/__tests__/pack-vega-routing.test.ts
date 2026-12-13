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
      findUnique: vi.fn(async () => null),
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
vi.mock("@/lib/generate/portrait-frame", () => ({
  frameContainsPerson: vi.fn(async () => true),
}));
vi.mock("@/lib/server-t", () => ({ serverT: vi.fn(async (key: string) => key) }));

import { generateDetailPack, POST as generatePost } from "@/app/api/generate/route";
import { chargeScreenedGeneration, refundGenerationDebit } from "@/lib/creem/credits-runtime";
import { resolveOutputSize } from "@/lib/generate/output-size";
import { PACK_BUDGET_MS } from "@/lib/generate/pack-timing";
import { packFailureReasonLabel } from "@/lib/generate/pack-summary";
import { db } from "@/lib/db";
import { prepareReferenceImage } from "@/lib/reference-image";
import { getSignedGetUrl } from "@/lib/s3";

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
  vi.mocked(prepareReferenceImage).mockImplementation(async (url: string) => url);
  vi.mocked(getSignedGetUrl).mockImplementation(async () => "https://cdn.example/signed.jpg");
  vi.mocked(db.generatedImage.findUnique).mockResolvedValue(null as never);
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
    expect(detail?.referenceImageUrl).toBe(STYLE);
    expect(detail?.prompt).toContain("Do not add a person");
    expect(detail?.prompt).toContain("material close-up");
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

  it("uses the selected frame for selling_points and leaves an unspecified pack on Vega 1.5 Pro", async () => {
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
    expect(resolveOutputSize(undefined, "selling_points")).toEqual({ width: 1024, height: 1024, edge: 1024 });
    expect(smallShots).toEqual([
      { width: 1024, height: 1024 },
      { width: 1024, height: 1024 },
    ]);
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
      detailTypes: [
        { key: "selling_points", prompt: "three feature callouts" },
        { key: "detail", prompt: "detail shot" },
      ],
    }));
    expect(large.status).toBe(200);
    expect(resolveOutputSize("2048", "selling_points")).toEqual({ width: 2048, height: 2048, edge: 2048 });
    expect(pixels(createPrediction.mock.calls[0][0])).toEqual({ width: 2048, height: 2048 });
    expect(providersRequested().filter((name) => name !== "vega")).toEqual([]);
    expect(vi.mocked(chargeScreenedGeneration).mock.calls[0][0]).toMatchObject({ imageCount: 1, creditAmount: 6 });

    createPrediction.mockClear();
    vi.mocked(chargeScreenedGeneration).mockClear();
    const portrait = await generatePost(post({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      outputSize: "768x1024",
      detailTypes: [
        { key: "selling_points", prompt: "three feature callouts" },
        { key: "detail", prompt: "detail shot" },
      ],
    }));
    expect(portrait.status).toBe(200);
    const portraitShots = createPrediction.mock.calls.map((call) => pixels(call[0]));
    expect(portraitShots).toHaveLength(2);
    expect(portraitShots.every((shot) => shot.width === 768 && shot.height === 1024)).toBe(true);
    for (const call of vi.mocked(chargeScreenedGeneration).mock.calls) {
      expect(call[0].imageCount).toBe(1);
      expect(call[0].creditAmount).toBe(3);
    }
  });
});

describe("style-lock reference images", () => {
  const shots = [
    { key: "lifestyle", prompt: "lifestyle shot" },
    { key: "detail", prompt: "detail shot" },
  ];

  function bothEngines() {
    stubVegaEnv();
    getProviderMock.mockImplementation((name?: string) => {
      if (name === "vega" || name === "vega-lite") {
        return {
          createPrediction,
          getPrediction,
          model: name === "vega-lite" ? "wand-vega-image-lite" : "wand-vega-image-1.5-pro",
        };
      }
      throw new Error(`${name} must not run this pack`);
    });
  }

  function sent() {
    return createPrediction.mock.calls.map((call) => call[0] as {
      prompt: string;
      productImageUrl: string;
      referenceImageUrl?: string;
    });
  }

  function byPrompt(prompt: string) {
    return sent().find((input) => input.prompt.includes(prompt));
  }

  beforeEach(() => {
    bothEngines();
  });

  it("sends no second image when style lock is off, on Vega 1.5 Pro and Vega Lite", async () => {
    for (const engineType of ["vega", "vega-lite"] as const) {
      vi.mocked(prepareReferenceImage).mockClear();
      createPrediction.mockClear();
      const res = await generatePost(post({
        imageProjectId: "proj_1",
        productImageId: "img_1",
        engineType,
        detailTypes: shots,
      }));
      expect(res.status, engineType).toBe(200);
      expect(byPrompt("lifestyle shot")?.referenceImageUrl, engineType).toBeUndefined();
      expect(byPrompt("detail shot")?.referenceImageUrl, engineType).toBeUndefined();
      expect(byPrompt("lifestyle shot")?.productImageUrl, engineType).toBe(PRODUCT);
      const prepared = vi.mocked(prepareReferenceImage).mock.calls.map((call) => call[0]);
      expect(prepared, engineType).toEqual([PRODUCT]);
      const credit = engineType === "vega-lite" ? 1 : 3;
      expect(vi.mocked(chargeScreenedGeneration).mock.calls.at(-1)?.[0]).toMatchObject({
        imageCount: 1,
        creditAmount: credit,
      });
    }
  });

  it("sends the uploaded style image to every styled shot and not the product or the latest result", async () => {
    const dataUrl = `data:image/png;base64,${"B".repeat(32)}`;
    const latest = "https://cdn.example/latest-result.png";
    const keys = ["lifestyle", "in_use", "detail", "multi_angle", "flatlay", "compare"] as const;
    const res = await generatePost(post({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      engineType: "vega",
      sceneStyle: "cosy",
      referenceImageUrl: latest,
      styleReferenceUrl: dataUrl,
      referenceHasPerson: false,
      detailTypes: keys.map((key) => ({ key, prompt: `${key} shot` })),
    }));
    expect(res.status).toBe(200);
    const inputs = createPrediction.mock.calls.map((call) => call[0] as {
      prompt: string;
      productImageUrl: string;
      referenceImageUrl?: string;
    });
    expect(inputs).toHaveLength(keys.length);
    for (const input of inputs) {
      expect(input.productImageUrl).toBe(PRODUCT);
      expect(input.referenceImageUrl).toBe(dataUrl);
      expect(input.referenceImageUrl).not.toBe(latest);
      expect(input.referenceImageUrl).not.toBe(PRODUCT);
      expect(input.prompt).toContain("Style reference: follow the provided reference image");
      expect(input.prompt.toLowerCase()).not.toContain("pure white");
    }
    const detail = inputs.find((input) => input.prompt.includes("detail shot"));
    expect(detail?.prompt).toContain("Do not add a person");
    expect(detail?.prompt).toContain("material close-up");
    const inUse = inputs.find((input) => input.prompt.includes("in_use shot"));
    expect(inUse?.referenceImageUrl).toBe(dataUrl);
    expect(inUse?.referenceImageUrl).not.toBe("https://cdn.example/out.png");
  });

  it("sends the uploaded style image on the beauty person close-up and keeps that shot's role", async () => {
    const style = "https://cdn.example/style-room.png";
    const face = "https://cdn.example/latest-face.png";
    const locked = await generatePost(post({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      engineType: "vega",
      category: "beauty",
      baseStyle: "a model applying cream on her face",
      referenceImageUrl: face,
      referenceHasPerson: true,
      styleReferenceUrl: style,
      detailTypes: [{ key: "detail", prompt: "serum on the cheek" }],
    }));
    expect(locked.status).toBe(200);
    const styled = createPrediction.mock.calls[0][0] as {
      prompt: string;
      productImageUrl: string;
      referenceImageUrl?: string;
      portraitImageUrl?: string;
    };
    expect(styled.productImageUrl).toBe(PRODUCT);
    expect(styled.referenceImageUrl).toBe(style);
    expect(styled.referenceImageUrl).not.toBe(face);
    expect(styled.referenceImageUrl).not.toBe(PRODUCT);
    expect(styled.portraitImageUrl).toBe(face);
    expect(styled.prompt).toContain("close-up of the product in use");
    expect(styled.prompt).toContain("on skin");
    expect(styled.prompt).toContain("Style reference: follow the provided reference image");
    expect(styled.prompt).toContain("The third image is the portrait reference");
    expect(styled.prompt).toContain("Do not take the person from the second image");
    expect(styled.prompt).not.toContain("IDENTICAL to the reference image");

    createPrediction.mockClear();
    const personOnly = await generatePost(post({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      engineType: "vega",
      category: "beauty",
      baseStyle: "a model applying cream on her face",
      referenceImageUrl: face,
      referenceHasPerson: true,
      detailTypes: [{ key: "detail", prompt: "serum on the cheek" }],
    }));
    expect(personOnly.status).toBe(200);
    const faceShot = createPrediction.mock.calls[0][0] as {
      prompt: string;
      referenceImageUrl?: string;
      portraitImageUrl?: string;
    };
    expect(faceShot.referenceImageUrl).toBe(face);
    expect(faceShot.portraitImageUrl).toBeUndefined();
    expect(faceShot.prompt).toContain("IDENTICAL to the reference image");
    expect(faceShot.prompt).not.toContain("Style reference: follow the provided reference image");
  });

  it("does not send a blob URL, and still follows the selected style when no style image is uploaded", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const blobPack = await generatePost(post({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      engineType: "vega",
      sceneStyle: "cosy",
      styleReferenceUrl: "blob:http://localhost/8c1a",
      detailTypes: [
        { key: "lifestyle", prompt: "lifestyle shot" },
        { key: "detail", prompt: "detail shot" },
      ],
    }));
    expect(blobPack.status).toBe(200);
    const blobInputs = createPrediction.mock.calls.map((call) => call[0] as {
      prompt: string;
      referenceImageUrl?: string;
      productImageUrl: string;
    });
    expect(blobInputs).toHaveLength(2);
    for (const input of blobInputs) {
      expect(input.referenceImageUrl).toBeUndefined();
      expect(input.productImageUrl).toBe(PRODUCT);
      expect(input.prompt).toContain("温馨家");
      expect(input.prompt).not.toContain("blob:");
    }
    const logged = warn.mock.calls.map((call) => call.map(String).join(" ")).join("\n");
    expect(logged).toContain("illegal_entry");
    expect(logged).not.toContain("blob:http");

    createPrediction.mockClear();
    const dataUrl = `data:image/png;base64,${"C".repeat(32)}`;
    const styledWhite = await generatePost(post({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      engineType: "vega",
      sceneStyle: "white",
      styleReferenceUrl: dataUrl,
      detailTypes: [{ key: "lifestyle", prompt: "lifestyle shot" }, { key: "detail", prompt: "detail shot" }],
    }));
    expect(styledWhite.status).toBe(200);
    const styled = createPrediction.mock.calls.map((call) => call[0] as { prompt: string; referenceImageUrl?: string });
    expect(styled).toHaveLength(2);
    for (const input of styled) {
      expect(input.referenceImageUrl).toBe(dataUrl);
      expect(input.prompt).toContain("Style reference: follow the provided reference image");
      expect(input.prompt.toLowerCase()).not.toContain("pure white");
    }

    createPrediction.mockClear();
    const whitePack = await generatePost(post({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      engineType: "vega",
      sceneStyle: "white",
      detailTypes: [{ key: "lifestyle", prompt: "lifestyle shot" }],
    }));
    expect(whitePack.status).toBe(200);
    const white = createPrediction.mock.calls[0][0] as { prompt: string; referenceImageUrl?: string };
    expect(white.referenceImageUrl).toBeUndefined();
    expect(white.prompt.toLowerCase()).toContain("pure white");
    expect(white.prompt).not.toContain("温馨家");
    warn.mockRestore();
  });

  it("prepares a legal style reference and sends it on the detail close-up", async () => {
    vi.mocked(prepareReferenceImage).mockImplementation(async (url: string) => (
      url === STYLE ? "https://cdn.example/style-prepared.png" : url
    ));
    for (const engineType of ["vega", "vega-lite"] as const) {
      createPrediction.mockClear();
      const res = await generatePost(post({
        imageProjectId: "proj_1",
        productImageId: "img_1",
        engineType,
        baseStyle: "cotton slippers",
        referenceImageUrl: STYLE,
        detailTypes: shots,
      }));
      expect(res.status, engineType).toBe(200);
      const json = await res.json();
      expect(json.failed, engineType).toEqual([]);
      expect(json.engine, engineType).toBe(engineType);
      expect(byPrompt("lifestyle shot")?.referenceImageUrl, engineType).toBe("https://cdn.example/style-prepared.png");
      const detail = byPrompt("detail shot");
      expect(detail?.referenceImageUrl, engineType).toBe("https://cdn.example/style-prepared.png");
      expect(detail?.productImageUrl, engineType).toBe(PRODUCT);
      expect(detail?.prompt, engineType).toContain("material close-up");
      expect(detail?.prompt, engineType).toContain("Do not add a person");
      expect(detail?.prompt, engineType).not.toContain("Person required");
      expect(vi.mocked(prepareReferenceImage).mock.calls.some((call) => call[0] === STYLE), engineType).toBe(true);
    }
  });

  it("does not send images[1] when the reference is the same product", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(db.productImage.findUnique).mockResolvedValueOnce({
      id: "img_1",
      s3Key: "products/sku.png",
      originalUrl: "https://pub.example.r2.dev/products/sku.png",
    } as never);
    vi.mocked(getSignedGetUrl).mockImplementation(async (key: string) => (
      `https://acct.example/bucket/${key}?X-Amz-Signature=redact-me`
    ));
    const res = await generatePost(post({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      engineType: "vega",
      baseStyle: "cotton slippers",
      referenceImageUrl: "https://pub.example.r2.dev/products/sku.png?X-Amz-Signature=redact-me",
      detailTypes: shots,
    }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.completed).toBe(2);
    expect(json.failed).toEqual([]);
    expect(byPrompt("lifestyle shot")?.referenceImageUrl).toBeUndefined();
    expect(byPrompt("detail shot")?.referenceImageUrl).toBeUndefined();
    expect(byPrompt("lifestyle shot")?.productImageUrl).toContain("/products/sku.png");
    const logged = warn.mock.calls.map((call) => call.map(String).join(" ")).join("\n");
    expect(logged).toContain("same_asset");
    expect(logged).not.toContain("redact-me");
    expect(logged).not.toContain("X-Amz-");

    createPrediction.mockClear();
    const queryOnly = await generatePost(post({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      engineType: "vega-lite",
      baseStyle: "cotton slippers",
      referenceImageUrl: `${PRODUCT}?X-Amz-Signature=redact-me`,
      detailTypes: [{ key: "lifestyle", prompt: "lifestyle shot" }],
    }));
    expect(queryOnly.status).toBe(200);
    expect(byPrompt("lifestyle shot")?.referenceImageUrl).toBeUndefined();
    expect(byPrompt("lifestyle shot")?.productImageUrl).toBe(PRODUCT);
    expect(vi.mocked(chargeScreenedGeneration).mock.calls.at(-1)?.[0]).toMatchObject({ creditAmount: 1 });
    const bothLogs = warn.mock.calls.map((call) => call.map(String).join(" ")).join("\n");
    expect(bothLogs).not.toContain("redact-me");
    expect(bothLogs).not.toContain("X-Amz-");
    warn.mockRestore();
  });

  it("keeps generating from the product image when the style reference is illegal", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const engineType of ["vega", "vega-lite"] as const) {
      createPrediction.mockClear();
      warn.mockClear();
      const res = await generatePost(post({
        imageProjectId: "proj_1",
        productImageId: "img_1",
        engineType,
        baseStyle: "cotton slippers",
        referenceImageUrl: "/api/generated-images/shot_1/file?X-Amz-Signature=redact-me",
        detailTypes: shots,
      }));
      expect(res.status, engineType).toBe(200);
      const json = await res.json();
      expect(json.completed, engineType).toBe(2);
      expect(json.failed, engineType).toEqual([]);
      expect(byPrompt("lifestyle shot")?.referenceImageUrl, engineType).toBeUndefined();
      expect(byPrompt("detail shot")?.referenceImageUrl, engineType).toBeUndefined();
      expect(byPrompt("lifestyle shot")?.productImageUrl, engineType).toBe(PRODUCT);
      const logged = warn.mock.calls.map((call) => call.map(String).join(" ")).join("\n");
      expect(logged, engineType).toContain("illegal_entry");
      expect(logged, engineType).not.toContain("redact-me");
      expect(logged, engineType).not.toContain("X-Amz-");
    }
    warn.mockRestore();
  });

  it("sends a resolved stored reference on the detail close-up", async () => {
    vi.mocked(db.generatedImage.findUnique).mockResolvedValue({
      s3Key: "generated/face.png",
      url: "https://pub.example.r2.dev/generated/face.png",
      project: { userId: "user_1" },
    } as never);
    vi.mocked(getSignedGetUrl).mockImplementation(async (key: string) => `https://cdn.example/signed/${key}`);
    vi.mocked(prepareReferenceImage).mockImplementation(async (url: string) => (
      url.includes("generated/face.png") ? "https://cdn.example/style-prepared.png" : url
    ));
    const res = await generatePost(post({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      engineType: "vega",
      baseStyle: "cotton slippers",
      referenceImageUrl: "/api/generated-images/shot_1/file",
      detailTypes: shots,
    }));
    expect(res.status).toBe(200);
    expect(byPrompt("lifestyle shot")?.referenceImageUrl).toBe("https://cdn.example/style-prepared.png");
    expect(byPrompt("detail shot")?.referenceImageUrl).toBe("https://cdn.example/style-prepared.png");
    expect(byPrompt("detail shot")?.prompt).toContain("Do not add a person");
    expect(vi.mocked(chargeScreenedGeneration).mock.calls.at(-1)?.[0]).toMatchObject({ creditAmount: 3 });
  });

  it("returns a Chinese reason before create when the product image is not a Vega entry", async () => {
    vi.mocked(prepareReferenceImage).mockResolvedValue("/products/sku.png");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const res = await generatePost(post({
      imageProjectId: "proj_1",
      productImageId: "img_1",
      engineType: "vega",
      baseStyle: "cotton slippers",
      referenceImageUrl: STYLE,
      detailTypes: shots,
    }));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe("invalid_product_image");
    expect(json.message).toContain("图片地址无效");
    expect(json.message).not.toBe("生成失败，请重试");
    expect(packFailureReasonLabel(json.message, "zh")).toBe(json.message);
    expect(packFailureReasonLabel(json.message, "zh")).not.toBe("生成失败，请重试");
    expect(createPrediction).not.toHaveBeenCalled();
    expect(chargeScreenedGeneration).not.toHaveBeenCalled();
    const logged = warn.mock.calls.map((call) => call.map(String).join(" ")).join("\n");
    expect(logged).toContain("images[0]");
    expect(logged).not.toContain("X-Amz-");
    warn.mockRestore();
  });
});
